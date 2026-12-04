import React, { useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { C } from '../../constants/colors';
import { showAlert } from '../../lib/helpers';
import {
  MAX_CAPTION_LENGTH,
  MAX_PROPOSAL_PHOTOS,
  PhotoDraft,
  photoPublicUrl,
  pickProposalPhoto,
} from '../../lib/proposalPhotos';

type Props = {
  value: PhotoDraft[];
  onChange: (next: PhotoDraft[]) => void;
};

/** Até 4 fotos do local (câmera ou galeria), cada uma com legenda opcional. */
export default function PhotoPicker({ value, onChange }: Props) {
  const [busy, setBusy] = useState(false);
  const canAdd = value.length < MAX_PROPOSAL_PHOTOS;

  const add = async (source: 'camera' | 'library') => {
    if (!canAdd || busy) return;
    setBusy(true);
    try {
      const uri = await pickProposalPhoto(source);
      if (uri) onChange([...value, { key: `new_${Date.now()}`, uri, caption: '' }]);
    } catch (e: any) {
      showAlert('Fotos', e?.message || 'Não foi possível adicionar a foto.');
    } finally {
      setBusy(false);
    }
  };

  const update = (key: string, caption: string) =>
    onChange(value.map((p) => (p.key === key ? { ...p, caption } : p)));
  const remove = (key: string) => onChange(value.filter((p) => p.key !== key));

  return (
    <View style={styles.card}>
      <Text style={styles.title}>FOTOS DO LOCAL (OPCIONAL)</Text>
      <Text style={styles.sub}>
        Até {MAX_PROPOSAL_PHOTOS} fotos. Mostre ao cliente onde vai cada ponto.
      </Text>

      {value.map((p) => (
        <View key={p.key} style={styles.row}>
          <Image source={{ uri: p.uri || (p.path ? photoPublicUrl(p.path) : '') }} style={styles.thumb} />
          <View style={{ flex: 1 }}>
            <TextInput
              style={styles.caption}
              value={p.caption}
              onChangeText={(t) => update(p.key, t)}
              placeholder="Legenda (ex: Ponto da câmera 1)"
              placeholderTextColor={C.subtle}
              maxLength={MAX_CAPTION_LENGTH}
            />
            <TouchableOpacity onPress={() => remove(p.key)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
              <Text style={styles.remove}>Remover foto</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}

      {canAdd && (
        <View style={styles.actions}>
          {busy ? (
            <ActivityIndicator color={C.blue} />
          ) : (
            <>
              <TouchableOpacity style={styles.btn} onPress={() => add('camera')} activeOpacity={0.8}>
                <Text style={styles.btnTxt}>📷 Tirar foto</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btn} onPress={() => add('library')} activeOpacity={0.8}>
                <Text style={styles.btnTxt}>🖼️ Da galeria</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: C.blueBorder,
    borderRadius: 14,
    padding: 14,
    marginTop: 14,
  },
  title: { fontSize: 11, fontWeight: '800', color: C.muted, letterSpacing: 0.6 },
  sub: { fontSize: 12, color: C.muted, marginTop: 4, marginBottom: 10 },
  row: { flexDirection: 'row', gap: 10, marginBottom: 10, alignItems: 'flex-start' },
  thumb: { width: 72, height: 72, borderRadius: 10, backgroundColor: C.grayBg },
  caption: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
    backgroundColor: '#f8fafc',
    color: C.ink,
  },
  remove: { color: C.redText, fontSize: 12, fontWeight: '700', marginTop: 6 },
  actions: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  btn: {
    flex: 1,
    borderWidth: 1,
    borderColor: C.blueBorder,
    backgroundColor: C.blueBg,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  btnTxt: { color: C.blueText, fontWeight: '700', fontSize: 13 },
});
