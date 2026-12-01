/**
 * The laptop's address from anywhere (its tunnel), set on this phone: Settings'
 * Connection tile opens it. Laptops tell the phone their address by
 * themselves; this is for one that changed while the phone was away (a new
 * domain), or to try another. Saving it goes into the action log.
 */
import { useState } from "react";
import { TextInput, View } from "react-native";
import { hostOf } from "../../core/tunnel-address";
import { Btn, Overlay, Sheet, Txt } from "../lac";
import { font, k } from "../theme";

export function AddressSheet({
  name,
  now,
  custom,
  onSave,
  onClose,
}: {
  name: string;
  now: string;
  custom: boolean;
  onSave: (custom: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const [text, setText] = useState(now);
  const host = hostOf(text);
  return (
    <Overlay onClose={onClose} keep>
      <Sheet title={now ? "Tunnel address" : "Add the tunnel address"} onClose={onClose}>
        <Txt size={14} color={k.sub} style={{ marginBottom: 12, lineHeight: 20 }}>
          {name} tells this phone its address by itself. Set one here only when it changed while the
          phone was away (a new domain), or to try another.
        </Txt>
        <TextInput
          value={text}
          onChangeText={setText}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="ekatva-tunnel.example.dev"
          placeholderTextColor={k.mute}
          accessibilityLabel="The laptop's address"
          style={{
            color: k.text,
            fontFamily: font.mono,
            fontSize: 15,
            backgroundColor: k.ink,
            borderWidth: 1,
            borderColor: text && !host ? k.rose : k.line2,
            borderRadius: 16,
            paddingHorizontal: 16,
            paddingVertical: 13,
            marginBottom: 14,
          }}
        />
        <View style={{ gap: 10 }}>
          <Btn
            label="Use this address"
            kind="solid"
            disabled={!host}
            onPress={() => void onSave(host)}
          />
          {custom ? (
            <Btn label={`Use what ${name} says`} onPress={() => void onSave(null)} />
          ) : null}
        </View>
      </Sheet>
    </Overlay>
  );
}
