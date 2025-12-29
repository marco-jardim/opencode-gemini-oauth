import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { STORAGE_FILE } from "./constants.js";

export interface Account {
  email: string;
  refreshToken: string;
  accessToken?: string;
  expiresAt?: number;
  projectId?: string;
  managedProjectId?: string;
}

export interface StorageData {
  version: 1;
  accounts: Account[];
  activeIndex: number;
}

function getStoragePath(): string {
  const configDir =
    process.env.APPDATA ||
    (process.platform === "darwin"
      ? join(homedir(), "Library", "Application Support")
      : join(homedir(), ".config"));
  const opencodeDir = join(configDir, "opencode");

  if (!existsSync(opencodeDir)) {
    mkdirSync(opencodeDir, { recursive: true });
  }

  return join(opencodeDir, STORAGE_FILE);
}

export function loadStorage(): StorageData {
  const path = getStoragePath();

  if (!existsSync(path)) {
    return { version: 1, accounts: [], activeIndex: 0 };
  }

  try {
    const data = JSON.parse(readFileSync(path, "utf-8"));
    return {
      version: 1,
      accounts: data.accounts || [],
      activeIndex: data.activeIndex || 0,
    };
  } catch {
    return { version: 1, accounts: [], activeIndex: 0 };
  }
}

export function saveStorage(data: StorageData): void {
  const path = getStoragePath();
  writeFileSync(path, JSON.stringify(data, null, 2), "utf-8");
}

export function getActiveAccount(): Account | null {
  const storage = loadStorage();
  if (storage.accounts.length === 0) {
    return null;
  }
  return storage.accounts[storage.activeIndex] || storage.accounts[0] || null;
}

export function addOrUpdateAccount(account: Account): void {
  const storage = loadStorage();
  const existingIndex = storage.accounts.findIndex(
    (a) => a.email === account.email
  );

  if (existingIndex >= 0) {
    storage.accounts[existingIndex] = account;
    storage.activeIndex = existingIndex;
  } else {
    storage.accounts.push(account);
    storage.activeIndex = storage.accounts.length - 1;
  }

  saveStorage(storage);
}

export function removeAccount(email: string): void {
  const storage = loadStorage();
  const index = storage.accounts.findIndex((a) => a.email === email);

  if (index >= 0) {
    storage.accounts.splice(index, 1);
    if (storage.activeIndex >= storage.accounts.length) {
      storage.activeIndex = Math.max(0, storage.accounts.length - 1);
    }
    saveStorage(storage);
  }
}

export function setActiveAccount(email: string): boolean {
  const storage = loadStorage();
  const index = storage.accounts.findIndex((a) => a.email === email);

  if (index >= 0) {
    storage.activeIndex = index;
    saveStorage(storage);
    return true;
  }
  return false;
}

export function listAccounts(): Account[] {
  return loadStorage().accounts;
}
