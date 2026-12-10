import React, { useState } from 'react';
import { Building2, Plus } from 'lucide-react';
import { BRAND_TYPES, normalizeClientName, sameClient, type BrandType } from '../../services/projectFolders';

interface ProjectFolderFieldsProps {
    clients: string[];
    client: string;
    brandType: BrandType;
    onClientChange: (client: string) => void;
    onBrandChange: (brand: BrandType) => void;
    disabled?: boolean;
}

/**
 * Client and branded / unbranded pickers: where a banner project lives
 * (Banner type → Client → Branded / Unbranded → Project).
 */
export const ProjectFolderFields: React.FC<ProjectFolderFieldsProps> = ({
    clients,
    client,
    brandType,
    onClientChange,
    onBrandChange,
    disabled,
}) => {
    const isNewClient = !!client && !clients.some((c) => sameClient(c, client));
    const [addingClient, setAddingClient] = useState(isNewClient);
    const [newClient, setNewClient] = useState(isNewClient ? client : '');

    const chip = (active: boolean) =>
        `h-8 px-3 rounded-md border text-xs font-medium transition disabled:opacity-50 ${active
            ? 'border-red-500/60 bg-red-500/10 text-red-400'
            : 'border-ui-600 text-gray-300 hover:text-gray-50 hover:bg-overlay/[0.06]'}`;

    return (
        <div className="space-y-4">
            <div>
                <span className="text-[11px] text-gray-400 mb-1.5 flex items-center gap-1.5">
                    <Building2 size={12} /> Client
                </span>
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Client">
                    {clients.map((name) => {
                        const active = !addingClient && sameClient(client, name);
                        return (
                            <button
                                key={name}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                disabled={disabled}
                                onClick={() => {
                                    setAddingClient(false);
                                    onClientChange(name);
                                }}
                                className={chip(active)}
                            >
                                {name}
                            </button>
                        );
                    })}
                    <button
                        type="button"
                        role="radio"
                        aria-checked={addingClient}
                        disabled={disabled}
                        onClick={() => {
                            setAddingClient(true);
                            onClientChange(normalizeClientName(newClient));
                        }}
                        className={`${chip(addingClient)} inline-flex items-center gap-1`}
                    >
                        <Plus size={12} /> New client
                    </button>
                </div>
                {addingClient && (
                    <input
                        type="text"
                        autoFocus
                        aria-label="New client name"
                        value={newClient}
                        maxLength={60}
                        disabled={disabled}
                        onChange={(e) => {
                            setNewClient(e.target.value);
                            onClientChange(normalizeClientName(e.target.value));
                        }}
                        placeholder="Client name"
                        className="mt-2 w-full border border-ui-600 rounded-md px-3 py-2 text-sm bg-ui-800 text-gray-100 focus:border-red-500 focus:outline-none disabled:opacity-60"
                    />
                )}
            </div>

            <div>
                <span className="text-[11px] text-gray-400 mb-1.5 block">Type</span>
                <div className="inline-flex rounded-md border border-ui-600 p-0.5 bg-ui-800" role="radiogroup" aria-label="Branded or unbranded">
                    {BRAND_TYPES.map((brand) => {
                        const active = brandType === brand.id;
                        return (
                            <button
                                key={brand.id}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                disabled={disabled}
                                onClick={() => onBrandChange(brand.id)}
                                className={`h-7 px-4 rounded text-xs font-semibold transition disabled:opacity-50 ${active
                                    ? 'bg-red-600 text-white'
                                    : 'text-gray-400 hover:text-gray-50'}`}
                            >
                                {brand.label}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};
