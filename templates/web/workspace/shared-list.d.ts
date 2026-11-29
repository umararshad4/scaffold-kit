export interface SharedState { items: string[]; ready: boolean; message: string }
export interface SharedSession { add(value: string): void; close(): void }
export const initialList: SharedState;
export function openSharedList(update: (state: SharedState) => void): SharedSession;
export function submitItem(form: HTMLFormElement, session: SharedSession | null | undefined): void;
