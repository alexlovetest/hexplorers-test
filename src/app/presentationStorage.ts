export const PROJECTOR_SCALES = [1, 1.25, 1.5] as const;

let projectorProfile = false;

export const isProjectorProfile = () => projectorProfile;

export function setProjectorProfile(active: boolean) {
  projectorProfile = active;
}

export function preferenceKey(name: string) {
  return `exploratory.${projectorProfile ? 'projector.' : ''}${name}`;
}
