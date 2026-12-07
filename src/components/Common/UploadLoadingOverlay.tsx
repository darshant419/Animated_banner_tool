import React from 'react';
import { Loader2, Image as ImageIcon } from 'lucide-react';

interface UploadLoadingOverlayProps {
    visible: boolean;
    progress?: number;
    message?: string;
}

export const UploadLoadingOverlay: React.FC<UploadLoadingOverlayProps> = ({
    visible,
    progress,
    message = 'Uploading images…',
}) => {
    if (!visible) return null;

    return (
        <div
            className="fixed inset-0 z-[9999] flex items-center justify-center"
            style={{ background: 'rgba(15, 15, 24, 0.85)' }}
        >
            <div className="flex flex-col items-center gap-4 text-center">
                <div className="relative">
                    <Loader2 size={40} className="animate-spin text-red-500" />
                    <ImageIcon size={24} className="absolute -top-4 -left-4 bg-[#15151c] p-1 rounded-full text-gray-400" />
                </div>
                <h3 className="text-lg font-semibold text-gray-100">{message}</h3>
                {progress !== null && progress !== undefined && (
                    <>
                        <div className="w-64 h-1.5 bg-[#232330] rounded-full overflow-hidden">
                            <div
                                className="h-full bg-red-500 transition-all duration-200"
                                style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
                            />
                        </div>
                        <p className="text-xs text-gray-400 mt-1">{progress}%</p>
                    </>
                )}
            </div>
        </div>
    );
};
