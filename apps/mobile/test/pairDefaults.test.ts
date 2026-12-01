import { describe, expect, it } from "vitest";
import { PHONE_ALL, PHONE_DEFAULT } from "../src/core/laptops";
import { fingerprintOf, nameOf } from "../src/core/link";

describe("what a newly paired laptop may do on the phone", () => {
  it("starts with the low-risk things only, nothing that reads your messages", () => {
    for (const c of [
      "phone.sms",
      "phone.calls",
      "phone.files",
      "phone.notifications",
      "phone.clipboard",
      "phone.install",
      "phone.logs",
    ])
      expect(PHONE_DEFAULT).not.toContain(c);
    expect(PHONE_DEFAULT).toContain("phone.status");
    expect(PHONE_DEFAULT.every((c) => PHONE_ALL.includes(c))).toBe(true);
    expect(PHONE_ALL).toContain("phone.sms");
  });

  it("names the laptop from its welcome, an older link's hello, or what was known", () => {
    expect(nameOf({ name: "Ace" }, "", "old")).toBe("Ace");
    expect(nameOf({}, "Ace (hello)", "old")).toBe("Ace (hello)");
    expect(nameOf(null, "", "old")).toBe("old");
  });

  it("shows a key's short fingerprint", () => {
    expect(fingerprintOf(new Uint8Array([0x3f, 0x9a, 0x12, 0xc0, 0x7b, 0x44, 9, 9]))).toBe(
      "3F9A·12C0·7B44",
    );
  });
});
