// Augment Express Request with the file property added by multer.
import 'multer';

declare global {
  namespace Express {
    interface Request {
      file?: Express.Multer.File;
    }
  }
}

export {};