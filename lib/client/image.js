// A picture is shrunk here before it is encrypted. Redrawing it on a canvas also
// drops the file's metadata (camera, place, time).
const MARK = "\u0001img:";
const MAX_SIDE = 1280;
const MAX_BYTES = 200 * 1024;

export const imageText = (id) => `${MARK}${id}`;

// The picture id a decrypted message carries, or 0 for an ordinary message.
export const imageIdOf = (text) => (text?.startsWith(MARK) ? Number(text.slice(MARK.length)) || 0 : 0);

// Only a JPEG data URL is ever put on screen, whatever the sender encrypted.
export const isPicture = (url) => /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(url || "");

export const shrink = async (file) => {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("That file is not a picture this browser can read.");
  }
  const canvas = document.createElement("canvas");
  for (let side = MAX_SIDE; side >= 320; side = Math.round(side * 0.75)) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const pen = canvas.getContext("2d");
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.65, 0.5]) {
      const url = canvas.toDataURL("image/jpeg", quality);
      // Four base64 characters hold three bytes.
      if ((url.length - url.indexOf(",") - 1) * 0.75 <= MAX_BYTES) return url;
    }
  }
  throw new Error("That picture cannot be made small enough to send.");
};
