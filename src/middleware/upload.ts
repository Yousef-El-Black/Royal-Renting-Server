import multer from "multer";

// Photos stay in memory, because they are resized before they are saved.
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
});
