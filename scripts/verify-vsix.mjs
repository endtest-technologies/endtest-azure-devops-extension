import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

const extensionManifest = JSON.parse(fs.readFileSync('vss-extension.json', 'utf8'));
const packageName = `${extensionManifest.publisher}.${extensionManifest.id}-${extensionManifest.version}.vsix`;
const packagePath = path.join('dist', packageName);

if (!fs.existsSync(packagePath)) {
  throw new Error(`VSIX package not found: ${packagePath}`);
}

const zip = await JSZip.loadAsync(fs.readFileSync(packagePath));
const vsixManifestFile = zip.file('extension.vsixmanifest');
const iconPath = extensionManifest.icons?.default;

if (!vsixManifestFile) {
  throw new Error('extension.vsixmanifest is missing from the VSIX package.');
}

if (!iconPath) {
  throw new Error('The extension manifest does not define icons.default.');
}

const vsixManifest = await vsixManifestFile.async('string');
const escapedIconPath = iconPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

if (!new RegExp(`<Icon>${escapedIconPath}<\\/Icon>`).test(vsixManifest)) {
  throw new Error(`The generated VSIX manifest does not reference the icon: ${iconPath}`);
}

if (!vsixManifest.includes('Microsoft.VisualStudio.Services.Icons.Default')) {
  throw new Error('The generated VSIX manifest does not contain the Marketplace icon asset.');
}

if (!zip.file(iconPath)) {
  throw new Error(`The icon file is missing from the VSIX package: ${iconPath}`);
}

console.log(`Verified Marketplace icon in ${packagePath}.`);
