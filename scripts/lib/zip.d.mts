export declare function crc32(buf: Uint8Array): number;
export declare function createZip(entries: { name: string; data: Buffer }[]): Buffer;
export declare function readZip(buf: Buffer): { name: string; data: Buffer; crcOk: boolean }[];
