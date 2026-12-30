import { useAccessStore } from './accessStore';
import { can, canDeleteAsset, canDeleteBanner, type Action, type Member } from './permissions';

/** The signed-in member and every "can this person…?" answer screens need. */
export function useAccess(): {
    member: Member | null;
    localMode: boolean;
    direct: boolean;
    can: (a: Action) => boolean;
    canDeleteBanner: (b: { createdById?: string }) => boolean;
    canDeleteAsset: (a: { projectId?: string }) => boolean;
} {
    const member = useAccessStore((s) => s.member);
    const localMode = useAccessStore((s) => s.localMode);
    const direct = useAccessStore((s) => s.direct);
    return {
        member,
        localMode,
        direct,
        can: (action) => can(member, action),
        canDeleteBanner: (banner) => canDeleteBanner(member, banner),
        canDeleteAsset: (asset) => canDeleteAsset(member, asset),
    };
}
