/** Picking photos and files from the device. */
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import type { AttachmentInput } from '../domain/types';

export async function pickImage(): Promise<AttachmentInput | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted && perm.accessPrivileges !== 'limited') throw new Error('OJ:Please allow photo access in your phone’s settings to add photos.');
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, allowsEditing: false });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  return { uri: a.uri, name: a.fileName ?? `photo-${Date.now()}.jpg`, mimeType: a.mimeType ?? 'image/jpeg', kind: 'image' };
}

const ALLOWED_FILES = ['application/pdf', 'image/*', 'text/plain', 'application/zip', 'application/vnd.openxmlformats-officedocument.*', 'application/msword', 'application/vnd.ms-excel'];

export async function pickFile(): Promise<AttachmentInput | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ALLOWED_FILES, copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  if (a.size != null && a.size > 10 * 1024 * 1024) throw new Error('OJ:Files can be up to 10 MB.');
  const isImage = (a.mimeType ?? '').startsWith('image/');
  return { uri: a.uri, name: a.name, mimeType: a.mimeType ?? null, kind: isImage ? 'image' : 'file' };
}
