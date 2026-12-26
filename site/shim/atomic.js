// server/lib/atomic.js for the public site: one storage write is whole by itself, so there is no temp file to rename.
import fs from "./fs.js?v=f0f797c6d9a4";

export const writeFileAtomic = (file, data) => fs.writeFileSync(file, data);
