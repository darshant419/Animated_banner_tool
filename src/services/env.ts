/** Cleans a build-time env value: trims it and drops stray quotes or trailing commas pasted from JSON. */
export const cleanEnv = (val?: string): string => {
    if (!val) return '';
    return val.trim().replace(/^["']|["',]+$/g, '').trim();
};
