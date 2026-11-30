/**
 * 读图片像素尺寸：只解析文件头，不依赖任何第三方库。
 *
 * 覆盖媒体库里实际会出现的格式：PNG / GIF / JPEG / WebP / AVIF。
 * 读不出来时返回 null，调用方按「尺寸未知」处理，不编造数字。
 */

import fs from "node:fs";

export interface ImageDimensions {
	width: number;
	height: number;
}

function png(buf: Buffer): ImageDimensions | null {
	// IHDR 紧跟 8 字节签名 + 4 字节长度 + 4 字节类型
	if (buf.length < 24) return null;
	if (buf.readUInt32BE(0) !== 0x89504e47) return null;
	return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function gif(buf: Buffer): ImageDimensions | null {
	if (buf.length < 10) return null;
	const sig = buf.toString("ascii", 0, 3);
	if (sig !== "GIF") return null;
	return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
}

function jpeg(buf: Buffer): ImageDimensions | null {
	if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
	let offset = 2;
	while (offset < buf.length - 9) {
		if (buf[offset] !== 0xff) {
			offset++;
			continue;
		}
		const marker = buf[offset + 1];
		// SOF0..SOF3 / SOF5..SOF7 / SOF9..SOF11 / SOF13..SOF15 都带尺寸
		if (
			(marker >= 0xc0 && marker <= 0xc3) ||
			(marker >= 0xc5 && marker <= 0xc7) ||
			(marker >= 0xc9 && marker <= 0xcb) ||
			(marker >= 0xcd && marker <= 0xcf)
		) {
			return {
				height: buf.readUInt16BE(offset + 5),
				width: buf.readUInt16BE(offset + 7),
			};
		}
		const segLen = buf.readUInt16BE(offset + 2);
		if (segLen < 2) return null;
		offset += 2 + segLen;
	}
	return null;
}

function webp(buf: Buffer): ImageDimensions | null {
	if (buf.length < 30) return null;
	if (buf.toString("ascii", 0, 4) !== "RIFF") return null;
	if (buf.toString("ascii", 8, 12) !== "WEBP") return null;
	const kind = buf.toString("ascii", 12, 16);
	if (kind === "VP8 ") {
		return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
	}
	if (kind === "VP8L") {
		const bits = buf.readUInt32LE(21);
		return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
	}
	if (kind === "VP8X") {
		const w = buf.readUIntLE(24, 3) + 1;
		const h = buf.readUIntLE(27, 3) + 1;
		return { width: w, height: h };
	}
	return null;
}

function avif(buf: Buffer): ImageDimensions | null {
	/* ispe box 里是 32 位宽高。在 ftyp avif 之后线性搜索 "ispe"，
	   找到后跳过版本+标志 4 字节，读 8 字节宽高。 */
	if (buf.length < 32) return null;
	if (buf.toString("ascii", 4, 8) !== "ftyp") return null;
	const brand = buf.toString("ascii", 8, 12);
	if (brand !== "avif" && brand !== "avis") return null;
	const idx = buf.indexOf("ispe", 0, "ascii");
	if (idx < 0 || idx + 16 > buf.length) return null;
	return { width: buf.readUInt32BE(idx + 8), height: buf.readUInt32BE(idx + 12) };
}

export function imageSize(filePath: string): ImageDimensions | null {
	try {
		// 头部 64KB 足够覆盖上述所有格式的元数据位置
		const fd = fs.openSync(filePath, "r");
		try {
			const buf = Buffer.alloc(65536);
			const read = fs.readSync(fd, buf, 0, buf.length, 0);
			const head = buf.subarray(0, read);
			return png(head) ?? gif(head) ?? webp(head) ?? jpeg(head) ?? avif(head);
		} finally {
			fs.closeSync(fd);
		}
	} catch {
		return null;
	}
}
