import { useState, useCallback } from 'react';
import { readFileAsBase64 } from '@/lib/file-utils';

const DEFAULT_ALLOWED_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
];

interface UseFileUploadOptions {
  maxSizeInBytes?: number;
  allowedMimeTypes?: string[];
  onError?: (error: string) => void;
}

export function useFileUpload(options: UseFileUploadOptions = {}) {
  const {
    maxSizeInBytes = 5 * 1024 * 1024, // 5MB default
    allowedMimeTypes = DEFAULT_ALLOWED_IMAGE_TYPES,
    onError,
  } = options;

  const [isUploading, setIsUploading] = useState(false);

  const uploadFile = useCallback(
    async (file: File): Promise<string | null> => {
      if (!file) return null;

      if (allowedMimeTypes.length > 0 && !allowedMimeTypes.includes(file.type)) {
        const errorMsg = `Unsupported file type (${file.type || 'unknown'}). Allowed: ${allowedMimeTypes.join(', ')}`;
        if (onError) onError(errorMsg);
        return null;
      }

      if (file.size > maxSizeInBytes) {
        const errorMsg = `File size exceeds the limit of ${Math.round(maxSizeInBytes / (1024 * 1024))}MB`;
        if (onError) onError(errorMsg);
        return null;
      }

      setIsUploading(true);
      try {
        const base64 = await readFileAsBase64(file);
        return base64;
      } catch (err) {
        if (onError) onError('Failed to read file: ' + (err as Error).message);
        return null;
      } finally {
        setIsUploading(false);
      }
    },
    [maxSizeInBytes, allowedMimeTypes, onError]
  );

  return {
    uploadFile,
    isUploading,
  };
}
