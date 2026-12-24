import qrcode from 'qrcode-generator';

/**
 * Generates an inline SVG string for QR codes entirely on the client side
 * without relying on third-party external APIs.
 */
export function generateLocalQrSvg(data: string, sizePx: number = 150): string {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(data || 'SI-MANGGA');
    qr.make();
    const moduleCount = qr.getModuleCount();
    const quietZone = 2;
    const totalModules = moduleCount + quietZone * 2;
    const paths: string[] = [];

    for (let row = 0; row < moduleCount; row++) {
      for (let col = 0; col < moduleCount; col++) {
        if (qr.isDark(row, col)) {
          paths.push(`M${col + quietZone},${row + quietZone}h1v1h-1z`);
        }
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} ${totalModules}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#ffffff"/><path d="${paths.join('')}" fill="#0F172A"/></svg>`;
  } catch {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${sizePx}" height="${sizePx}"><rect width="24" height="24" fill="#ffffff"/></svg>`;
  }
}

export function generateLocalQrDataUrl(data: string, sizePx: number = 150): string {
  const svg = generateLocalQrSvg(data, sizePx);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
