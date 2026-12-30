/** Compress a user-selected image in the browser so chat & profile photos upload fast on mobile data. */
export async function compressImageFile(
  file: File,
  options: { maxDim?: number; quality?: number } = {}
): Promise<string> {
  const maxDim = options.maxDim ?? 1280;
  const quality = options.quality ?? 0.82;

  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid photo (JPG, PNG, or WebP).');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Photo is too large. Please pick one under 15 MB.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected photo.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('This image format is not supported.'));
    el.src = dataUrl;
  });

  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.max(1, Math.round((height / width) * maxDim));
      width = maxDim;
    } else {
      width = Math.max(1, Math.round((width / height) * maxDim));
      height = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to prepare photo for upload.');
  ctx.drawImage(img, 0, 0, width, height);

  // Prefer WebP when supported for faster transfers; fallback to JPEG
  let out = canvas.toDataURL('image/webp', quality);
  if (!out.startsWith('data:image/webp')) {
    out = canvas.toDataURL('image/jpeg', quality);
  }
  return out;
}
