/* the v1 QR encoder (public/qr.js), bundled into the 2FA screen by esbuild */
declare module '*/qr.js' {
  const QR: { svg(text: string, px?: number): SVGSVGElement; encode(text: string): boolean[][] };
  export default QR;
}
