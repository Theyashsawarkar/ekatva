/**
 * The system file picker, loaded only when first needed (not at launch).
 * Outside components: the React Compiler can't compile an `import()` in one.
 */
export async function pickDocuments(multiple: boolean) {
  const DocumentPicker = await import("expo-document-picker");
  return DocumentPicker.getDocumentAsync({ multiple, copyToCacheDirectory: true });
}

/**
 * A photo from the camera (the phone's camera app), as the document picker's
 * shape: canceled, or one asset with a uri, a name and a size. Asks for the
 * camera the first time.
 */
export async function takePhoto(): Promise<
  | { canceled: true; assets: [] }
  | { canceled: false; assets: { uri: string; name: string; size?: number }[] }
> {
  const ImagePicker = await import("expo-image-picker");
  const ok = await ImagePicker.requestCameraPermissionsAsync();
  if (!ok.granted) throw new Error("ekatva may not use the camera");
  const r = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.85 });
  if (r.canceled || !r.assets.length) return { canceled: true, assets: [] };
  return {
    canceled: false,
    assets: r.assets.map((a) => ({
      uri: a.uri,
      name: a.fileName || `photo-${Date.now().toString(36)}.jpg`,
      size: a.fileSize,
    })),
  };
}
