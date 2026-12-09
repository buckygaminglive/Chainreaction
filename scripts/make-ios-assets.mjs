/**
 * The iOS app icon and launch splash, from the same mark as every other icon.
 *
 *   node scripts/make-ios-assets.mjs
 *
 * AppIcon: one 1024 px image (Xcode derives every size from it). Apple rejects
 * an App Store icon with an alpha channel, so it is flattened and stripped.
 * Splash: the launch storyboard's 2732 px square, the mark small and centred
 * on the app's background colour, so launch hands over to the game's first
 * frame without a flash.
 */
import sharp from 'sharp';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { icon, scaleForSafeZone } from './icon-3d.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const XC = join(ROOT, 'ios/App/App/Assets.xcassets');

const appIcon = join(XC, 'AppIcon.appiconset/AppIcon-512@2x.png');
await sharp(Buffer.from(icon('flat', 1024)), { density: 512 })
  .resize(1024, 1024)
  .flatten({ background: '#04060a' })
  .removeAlpha()
  .png({ compressionLevel: 9 })
  .toFile(appIcon);

const S = 2732;
const markPx = 560;
const mark = await sharp(Buffer.from(icon('bare', markPx, { markScale: scaleForSafeZone(0.9) })), { density: 512 })
  .resize(markPx, markPx)
  .png()
  .toBuffer();
const splash = await sharp({ create: { width: S, height: S, channels: 3, background: '#07090c' } })
  .composite([{ input: mark, gravity: 'centre' }])
  .png({ compressionLevel: 9 })
  .toBuffer();
for (const n of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  await sharp(splash).toFile(join(XC, 'Splash.imageset', n));
}
console.log('iOS icon + splash written');
