import { open } from 'node:fs/promises';

/** Limit bytes actually read, including if the open file grows after its stat. */
export async function readBoundedFile(path: string, maxBytes: number, label: string, limit: string): Promise<string> {
  const file = await open(path, 'r');
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > maxBytes) throw new Error('Choose a ' + label.toLowerCase() + ' file within the ' + limit + ' limit.');
    const data = Buffer.alloc(info.size + 1);
    let used = 0;
    while (used < data.length) {
      const { bytesRead } = await file.read(data, used, data.length - used);
      if (!bytesRead) break;
      used += bytesRead;
    }
    if (used !== info.size) throw new Error(label + ' file changed during read.');
    return data.toString('utf8', 0, used).replace(/^\uFEFF/, '');
  } finally { await file.close(); }
}
