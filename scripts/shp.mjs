import { closeSync, openSync, readFileSync, readSync } from "node:fs";

// Minimal readers for the two shapefile parts needed: polylines/polygons and their attribute table.
export const readTable = (file) => {
	const bytes = readFileSync(file);
	const count = bytes.readUInt32LE(4);
	const headerLength = bytes.readUInt16LE(8);
	const recordLength = bytes.readUInt16LE(10);
	const fields = [];
	for (let offset = 32; bytes[offset] !== 0x0d; offset += 32) {
		const name = bytes
			.toString("latin1", offset, offset + 11)
			.replace(/\0.*$/, "");
		fields.push({ name, length: bytes[offset + 16] });
	}
	const rows = [];
	for (let record = 0; record < count; record += 1) {
		let offset = headerLength + record * recordLength + 1;
		const row = {};
		for (const field of fields) {
			// Some tables pad with NUL bytes, others with spaces.
			row[field.name] = bytes
				.toString("utf8", offset, offset + field.length)
				.replace(/\0/g, "")
				.trim();
			offset += field.length;
		}
		rows.push(row);
	}
	return rows;
};

// Returns, per record, a list of parts; each part is a flat [lon, lat, lon, lat, ...] array.
export const readShapes = (file) => {
	const bytes = readFileSync(file);
	const shapes = [];
	let offset = 100;
	while (offset < bytes.length) {
		const contentLength = bytes.readUInt32BE(offset + 4) * 2;
		const start = offset + 8;
		const type = bytes.readInt32LE(start);
		const parts = [];
		if (type === 3 || type === 5 || type === 13 || type === 15) {
			const partCount = bytes.readInt32LE(start + 36);
			const pointCount = bytes.readInt32LE(start + 40);
			const pointsStart = start + 44 + partCount * 4;
			for (let part = 0; part < partCount; part += 1) {
				const from = bytes.readInt32LE(start + 44 + part * 4);
				const to =
					part + 1 < partCount
						? bytes.readInt32LE(start + 44 + (part + 1) * 4)
						: pointCount;
				const points = [];
				for (let point = from; point < to; point += 1) {
					points.push(
						bytes.readDoubleLE(pointsStart + point * 16),
						bytes.readDoubleLE(pointsStart + point * 16 + 8),
					);
				}
				parts.push(points);
			}
		}
		shapes.push(parts);
		offset = start + contentLength;
	}
	return shapes;
};

// Calls back with each line of a text file too large to read whole.
export const forEachLine = (file, onLine) => {
	const handle = openSync(file, "r");
	const chunk = Buffer.alloc(1 << 24);
	let rest = "";
	for (
		let read = readSync(handle, chunk);
		read > 0;
		read = readSync(handle, chunk)
	) {
		const lines = (rest + chunk.toString("utf8", 0, read)).split("\n");
		rest = lines.pop();
		for (const line of lines) if (line) onLine(line);
	}
	if (rest) onLine(rest);
	closeSync(handle);
};
