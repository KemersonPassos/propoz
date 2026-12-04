/**
 * Fotos do local na proposta (Tarefa 3).
 * Caminho no bucket `proposal-photos`: {user_id}/{proposal_id}/{uuid}.jpg
 * (o banco recusa qualquer outro formato — ver 20261209_proposal_photos.sql).
 */
import { decode } from 'base64-arraybuffer';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { reportAppError } from './logger';
import { supabase } from './supabase';

export const PHOTO_BUCKET = 'proposal-photos';
export const MAX_PROPOSAL_PHOTOS = 4;
export const MAX_CAPTION_LENGTH = 140;

export type ProposalPhoto = { path: string; caption?: string };

/** Foto na tela: já salva (`path`) ou nova, ainda só no aparelho (`uri`). */
export type PhotoDraft = { key: string; path?: string; uri?: string; caption: string };

export function normalizePhotos(raw: unknown): ProposalPhoto[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p: any) => p && typeof p.path === 'string' && p.path.length > 0)
    .map((p: any) => ({ path: String(p.path), caption: typeof p.caption === 'string' ? p.caption : '' }))
    .slice(0, MAX_PROPOSAL_PHOTOS);
}

export function photoPublicUrl(path: string): string {
  return supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
}

export function draftsFromPhotos(photos: unknown): PhotoDraft[] {
  return normalizePhotos(photos).map((p) => ({ key: p.path, path: p.path, caption: p.caption || '' }));
}

/** Câmera ou galeria; devolve JPEG com no máximo 1280px de largura e qualidade 0,7. */
export async function pickProposalPhoto(source: 'camera' | 'library'): Promise<string | null> {
  const perm =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error(
      source === 'camera'
        ? 'Permita o acesso à câmera para tirar a foto.'
        : 'Permita o acesso à galeria para escolher a foto.'
    );
  }

  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (result.canceled || !result.assets?.[0]) return null;

  const asset = result.assets[0];
  const actions = asset.width && asset.width > 1280 ? [{ resize: { width: 1280 } }] : [];
  const out = await ImageManipulator.manipulateAsync(asset.uri, actions, {
    compress: 0.7,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return out.uri;
}

async function uploadOne(localUri: string, path: string): Promise<void> {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(localUri)).blob();
    const { error } = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(path, blob, { contentType: 'image/jpeg', upsert: false });
    if (error) throw error;
    return;
  }
  const base64 = await FileSystem.readAsStringAsync(localUri, { encoding: 'base64' });
  const { error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, decode(base64), { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
}

/**
 * Sobe as fotos novas, apaga do storage as que saíram e grava `proposals.photos`.
 * Precisa do id da proposta (por isso roda DEPOIS do insert).
 * Devolve quantas fotos novas falharam (a proposta continua salva).
 */
export async function syncProposalPhotos(
  userId: string,
  proposalId: string,
  drafts: PhotoDraft[],
  previous: ProposalPhoto[] = []
): Promise<{ photos: ProposalPhoto[]; failed: number }> {
  const photos: ProposalPhoto[] = [];
  let failed = 0;

  for (const d of drafts.slice(0, MAX_PROPOSAL_PHOTOS)) {
    const caption = d.caption.trim().slice(0, MAX_CAPTION_LENGTH);
    if (d.path) {
      photos.push({ path: d.path, caption });
      continue;
    }
    if (!d.uri) continue;
    const path = `${userId}/${proposalId}/${Crypto.randomUUID()}.jpg`;
    try {
      await uploadOne(d.uri, path);
      photos.push({ path, caption });
    } catch (e) {
      failed += 1;
      reportAppError('photos.upload', e, { proposalId });
    }
  }

  const { error } = await supabase.from('proposals').update({ photos }).eq('id', proposalId);
  if (error) throw error;

  const kept = new Set(photos.map((p) => p.path));
  const removed = previous.map((p) => p.path).filter((p) => !kept.has(p));
  if (removed.length > 0) {
    const { error: rmError } = await supabase.storage.from(PHOTO_BUCKET).remove(removed);
    if (rmError) reportAppError('photos.remove', rmError, { proposalId });
  }

  return { photos, failed };
}
