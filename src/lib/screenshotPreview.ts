/** Accept raster previews embedded in local exports; drop URLs and SVG. */
export function localScreenshot(value: unknown): string {
  if (typeof value !== 'string') return '';
  return /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/]+={0,2}$/i.test(value) ? value : '';
}

export async function screenshotPreview(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 16_000_000) {
      throw new Error('Screenshot dimensions are too large. Maximum size is 16 megapixels.');
    }
    const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare the screenshot preview.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.64);
  } finally {
    bitmap.close();
  }
}
