// Foto profil diperkecil di perangkat (potong tengah persegi, 192 px, JPEG) agar ringan disimpan di perangkat ini.
export const PHOTO_SIZE = 192;
export const MAX_INPUT_BYTES = 8 * 1024 * 1024;

/** Ukuran potongan persegi di tengah gambar (fungsi murni, mudah diuji). */
export function centerSquare(width, height) {
  const side = Math.min(width, height);
  return { sx: Math.round((width - side) / 2), sy: Math.round((height - side) / 2), side };
}

export function validatePhotoFile(file) {
  if (!file) return 'Pilih foto dulu.';
  if (!/^image\/(jpeg|png|webp|gif|heic|heif)$/i.test(file.type || '')) return 'File harus berupa gambar (JPG, PNG, atau WEBP).';
  if (file.size > MAX_INPUT_BYTES) return 'Ukuran foto terlalu besar (maks. 8 MB).';
  return '';
}

export async function fileToAvatarDataUrl(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Foto tidak bisa dibaca. Coba foto lain.'));
      i.src = url;
    });
    const { sx, sy, side } = centerSquare(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = PHOTO_SIZE;
    canvas.height = PHOTO_SIZE;
    canvas.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}
