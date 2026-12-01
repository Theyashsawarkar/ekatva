//! What keeps one address from wearing the link down (2026-12-01):
//!
//! - **Failed attempts** (a broken handshake, an unknown phone, a used
//!   pairing code): 10 in 10 minutes shut that address out for the rest of
//!   them.
//! - **Connections that gave up** (timed out or went away mid-handshake): a
//!   phone on weak mobile data does that, so they don't count as failures,
//!   but 60 in 10 minutes still shut the address out (a flood of
//!   half-handshakes costs a thread and a key exchange each).
//! - **Handshakes in flight**: at most 64 at once from the network and 64
//!   from this laptop (the tunnel's connections come from here), in separate
//!   pools so neither can starve the other; at most 8 per address. A network
//!   peer's address is known when it connects, so it's counted (and checked
//!   for a shut-out) before a byte is read: stalled connections from one
//!   address can't fill the pool (the network pentest's lock-out,
//!   2026-12-01). The tunnel's are counted by the address it forwards for,
//!   once its headers are read. Past a cap a connection is closed at once.
//!
//! The per-address tables forget addresses whose window is over, so many
//! addresses can't grow them without end.

use std::collections::HashMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

pub const WINDOW: Duration = Duration::from_secs(10 * 60);
pub const MAX_FAILURES: u32 = 10;
pub const MAX_GAVE_UP: u32 = 60;
pub const MAX_HANDSHAKING: usize = 64;
pub const MAX_HANDSHAKING_PER_IP: u32 = 8;
/// Past this many addresses, the ones whose window is over are dropped.
const PRUNE_AT: usize = 1024;

#[derive(Default)]
struct Tables {
    failures: HashMap<String, (u32, Instant)>,
    gave_up: HashMap<String, (u32, Instant)>,
    handshaking: HashMap<String, u32>,
}

#[derive(Default)]
pub struct Limits {
    tables: Mutex<Tables>,
    /// Handshakes in flight from the network, and from this laptop.
    remote: AtomicUsize,
    local: AtomicUsize,
}

fn bump(map: &mut HashMap<String, (u32, Instant)>, ip: &str) {
    if map.len() >= PRUNE_AT {
        map.retain(|_, (_, since)| since.elapsed() <= WINDOW);
    }
    let e = map.entry(ip.to_string()).or_insert((0, Instant::now()));
    if e.1.elapsed() > WINDOW {
        *e = (0, Instant::now());
    }
    e.0 += 1;
}

fn over(map: &mut HashMap<String, (u32, Instant)>, ip: &str, max: u32) -> bool {
    match map.get(ip) {
        Some((_, since)) if since.elapsed() > WINDOW => {
            map.remove(ip);
            false
        }
        Some((n, _)) => *n >= max,
        None => false,
    }
}

impl Limits {
    fn lock(&self) -> MutexGuard<'_, Tables> {
        self.tables.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Too many failed attempts, or too many connections that gave up, lately.
    pub fn shut_out(&self, ip: &str) -> bool {
        let mut t = self.lock();
        over(&mut t.failures, ip, MAX_FAILURES) || over(&mut t.gave_up, ip, MAX_GAVE_UP)
    }

    pub fn failed(&self, ip: &str) {
        bump(&mut self.lock().failures, ip);
    }

    pub fn gave_up(&self, ip: &str) {
        bump(&mut self.lock().gave_up, ip);
    }

    /// A new connection may start: from the network (`peer`, its address,
    /// counted and checked now) or from this laptop (`peer` None: counted by
    /// the address it forwards for, in `for_ip`). None past a cap or for a
    /// shut-out address. The ticket gives its places back when dropped.
    pub fn admit(self: &Arc<Self>, peer: Option<&str>) -> Option<Ticket> {
        let pool = if peer.is_some() { &self.remote } else { &self.local };
        if pool.fetch_add(1, Ordering::AcqRel) >= MAX_HANDSHAKING {
            pool.fetch_sub(1, Ordering::AcqRel);
            return None;
        }
        let mut t = Ticket { limits: self.clone(), local: peer.is_none(), ip: None };
        if let Some(ip) = peer
            && (self.shut_out(ip) || !t.count(ip))
        {
            return None; // dropping t gives the pool's place back
        }
        Some(t)
    }

    #[cfg(test)]
    fn in_flight(&self) -> usize {
        self.remote.load(Ordering::Acquire) + self.local.load(Ordering::Acquire)
    }
}

/// One handshake in flight: its place in its pool and, once its address is
/// known, under that address's cap.
pub struct Ticket {
    limits: Arc<Limits>,
    local: bool,
    ip: Option<String>,
}

impl Ticket {
    fn count(&mut self, ip: &str) -> bool {
        let mut t = self.limits.lock();
        let n = t.handshaking.entry(ip.to_string()).or_insert(0);
        if *n >= MAX_HANDSHAKING_PER_IP {
            return false;
        }
        *n += 1;
        self.ip = Some(ip.to_string());
        true
    }

    /// Counts a forwarded connection against the address it's for; false when
    /// that address already has too many in flight. (A network peer was
    /// counted when it connected.)
    pub fn for_ip(&mut self, ip: &str) -> bool {
        self.ip.is_some() || self.count(ip)
    }
}

impl Drop for Ticket {
    fn drop(&mut self) {
        let pool = if self.local { &self.limits.local } else { &self.limits.remote };
        pool.fetch_sub(1, Ordering::AcqRel);
        if let Some(ip) = self.ip.take() {
            let mut t = self.limits.lock();
            if let Some(n) = t.handshaking.get_mut(&ip) {
                *n -= 1;
                if *n == 0 {
                    t.handshaking.remove(&ip);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn failures_shut_an_address_out_and_gave_ups_only_in_numbers() {
        let l = Limits::default();
        for _ in 0..MAX_FAILURES - 1 {
            l.failed("a");
        }
        assert!(!l.shut_out("a"));
        l.failed("a");
        assert!(l.shut_out("a"));
        assert!(!l.shut_out("b"));
        // A few connections that gave up (weak data) aren't enough...
        for _ in 0..10 {
            l.gave_up("b");
        }
        assert!(!l.shut_out("b"));
        // ...a flood of them is.
        for _ in 10..MAX_GAVE_UP {
            l.gave_up("b");
        }
        assert!(l.shut_out("b"));
    }

    #[test]
    fn handshakes_in_flight_are_capped_per_address_from_the_first_byte() {
        let l = Arc::new(Limits::default());
        // One network address: 8, then refused before reading anything.
        let same: Vec<Ticket> = (0..MAX_HANDSHAKING_PER_IP).map(|_| l.admit(Some("10.0.0.9")).unwrap()).collect();
        assert!(l.admit(Some("10.0.0.9")).is_none(), "a ninth from the same address");
        assert!(l.admit(Some("10.0.0.8")).is_some(), "another address still gets in");
        drop(same);
        assert_eq!(l.in_flight(), 0);
        // A shut-out address is refused at once.
        for _ in 0..MAX_FAILURES {
            l.failed("10.0.0.7");
        }
        assert!(l.admit(Some("10.0.0.7")).is_none());
    }

    #[test]
    fn the_network_and_the_tunnel_have_pools_of_their_own() {
        let l = Arc::new(Limits::default());
        // The network's pool full (many addresses)...
        let net: Vec<Ticket> =
            (0..MAX_HANDSHAKING).map(|i| l.admit(Some(&format!("10.1.{}.{}", i / 8, i % 8))).unwrap()).collect();
        assert!(l.admit(Some("10.9.9.9")).is_none(), "past the network's cap");
        // ...the tunnel still gets in, and is counted by the address it forwards for.
        let mut tun = l.admit(None).unwrap();
        assert!(tun.for_ip("203.0.113.5"));
        let mut more: Vec<Ticket> = Vec::new();
        for _ in 1..MAX_HANDSHAKING_PER_IP {
            let mut t = l.admit(None).unwrap();
            assert!(t.for_ip("203.0.113.5"));
            more.push(t);
        }
        let mut ninth = l.admit(None).unwrap();
        assert!(!ninth.for_ip("203.0.113.5"));
        drop((net, tun, more, ninth));
        assert_eq!(l.in_flight(), 0);
        let all: Vec<Ticket> = (0..MAX_HANDSHAKING).map(|_| l.admit(None).unwrap()).collect();
        assert!(l.admit(None).is_none(), "past the tunnel's cap");
        drop(all);
        assert_eq!(l.in_flight(), 0);
    }
}
