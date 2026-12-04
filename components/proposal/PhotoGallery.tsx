import React, { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { C } from '../../constants/colors';
import { normalizePhotos, photoPublicUrl } from '../../lib/proposalPhotos';

type Props = { photos: unknown; title?: string };

/** Galeria somente leitura (página do cliente e detalhe da proposta). Vazia = não aparece. */
export default function PhotoGallery({ photos, title = 'FOTOS DO LOCAL' }: Props) {
  const list = normalizePhotos(photos);
  const [open, setOpen] = useState<string | null>(null);
  if (list.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      <View style={styles.grid}>
        {list.map((p) => {
          const url = photoPublicUrl(p.path);
          return (
            <TouchableOpacity key={p.path} style={styles.cell} onPress={() => setOpen(url)} activeOpacity={0.85}>
              <Image source={{ uri: url }} style={styles.img} resizeMode="cover" />
              {!!p.caption && (
                <Text style={styles.caption} numberOfLines={2}>
                  {p.caption}
                </Text>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      <Modal visible={!!open} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <Pressable style={styles.overlay} onPress={() => setOpen(null)}>
          {open && <Image source={{ uri: open }} style={styles.full} resizeMode="contain" />}
          <Text style={styles.close}>Toque para fechar</Text>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {},
  title: { fontSize: 11, fontWeight: '800', color: C.muted, letterSpacing: 0.8, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: { width: '48%' },
  img: { width: '100%', aspectRatio: 4 / 3, borderRadius: 10, backgroundColor: C.grayBg },
  caption: { fontSize: 12, color: C.slate, marginTop: 4 },
  overlay: { flex: 1, backgroundColor: 'rgba(13,22,38,0.92)', justifyContent: 'center', alignItems: 'center' },
  full: { width: '94%', height: '80%' },
  close: { color: '#fff', marginTop: 12, fontSize: 13, opacity: 0.8 },
});
