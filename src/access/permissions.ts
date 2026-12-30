export type Role = 'owner' | 'admin' | 'user';

export interface Member {
    uid: string;
    name: string;
    email: string;
    role: Role;
    active: boolean;
    createdAt?: number;
}

export type Action = 'banner.deleteAny' | 'library.delete' | 'people.manage';

export const MEDTRIX_DOMAIN = 'medtrixhealthcare.com';

export function isMedtrixEmail(email: string | null | undefined): boolean {
    if (!email) return false;
    return email.trim().toLowerCase().endsWith(`@${MEDTRIX_DOMAIN}`);
}

const isActive = (member: Member | null): member is Member => !!member && member.active;

const isOwnerOrAdmin = (member: Member): boolean =>
    member.role === 'owner' || member.role === 'admin';

export function can(member: Member | null, action: Action): boolean {
    if (!isActive(member)) return false;
    switch (action) {
        case 'banner.deleteAny':
        case 'library.delete':
            return isOwnerOrAdmin(member);
        case 'people.manage':
            return member.role === 'owner';
        default:
            return false;
    }
}

export function canDeleteBanner(member: Member | null, banner: { createdById?: string }): boolean {
    if (!isActive(member)) return false;
    return banner.createdById === member.uid || can(member, 'banner.deleteAny');
}

export function canDeleteAsset(member: Member | null, asset: { projectId?: string }): boolean {
    if (!isActive(member)) return false;
    return !!asset.projectId || can(member, 'library.delete');
}

export function canChangeMember(actor: Member | null, target: Member): boolean {
    if (!can(actor, 'people.manage')) return false;
    return target.uid !== actor?.uid && target.role !== 'owner';
}
