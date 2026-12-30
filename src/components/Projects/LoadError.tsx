import React from 'react';

interface LoadErrorProps {
    onRetry: () => void;
    className?: string;
}

/** Shown in place of a banner list when loading it failed. */
export const LoadError: React.FC<LoadErrorProps> = ({ onRetry, className = '' }) => (
    <div role="alert" className={`flex flex-col items-center gap-3 text-center ${className}`}>
        <p className="text-sm text-red-400">Couldn&apos;t load banners.</p>
        <button
            type="button"
            onClick={onRetry}
            className="px-3 py-1.5 rounded-md text-xs font-semibold bg-red-600 text-white hover:bg-red-700"
        >
            Retry
        </button>
    </div>
);
