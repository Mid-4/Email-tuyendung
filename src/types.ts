export interface Template {
  id: string;
  name: string;
  subject: string;
  body: string;
}

export interface Settings {
  clientId: string;
  hasClientSecret: boolean;
  loggedIn: boolean;
  /** Các tài khoản Gmail đã đăng nhập (công ty + cá nhân). */
  accounts: string[];
  /** Tài khoản đang dùng để gửi. */
  activeEmail: string;
  redirectPort: number;
  companyName: string;
  senderName: string;
  address: string;
  hotline: string;
  defaultTime: string;
  delayMs: number;
  templates: Template[];
}

export type SettingsPatch = Partial<Omit<Settings, 'hasClientSecret' | 'loggedIn' | 'accounts' | 'activeEmail' | 'templates'>> & {
  clientSecret?: string;
};

export interface OutMail {
  to: string;
  subject: string;
  text: string;
}

export interface MailResult {
  to: string;
  ok: boolean;
  error?: string;
}

export type SendStatus = 'pending' | 'sending' | 'sent' | 'error' | 'cancelled';

export interface Progress {
  index: number;
  to: string;
  status: SendStatus;
  error?: string;
}

export interface UpdateStatus {
  state: 'downloading' | 'ready';
  version: string;
}

declare global {
  interface Window {
    api: {
      getSettings(): Promise<Settings>;
      saveSettings(patch: SettingsPatch): Promise<Settings>;
      saveTemplates(t: Template[]): Promise<Settings>;
      resetTemplates(): Promise<Settings>;
      login(): Promise<Settings>;
      switchAccount(email: string): Promise<Settings>;
      logout(email: string): Promise<Settings>;
      sendMails(mails: OutMail[]): Promise<MailResult[]>;
      cancelSend(): Promise<void>;
      openExternal(url: string): Promise<void>;
      /** Logo công ty dạng data URL ('' nếu không có). */
      getLogo(): Promise<string>;
      onProgress(cb: (p: Progress) => void): () => void;
      onAuthExpired(cb: (email: string) => void): () => void;
      getUpdate(): Promise<UpdateStatus | null>;
      installUpdate(): Promise<void>;
      onUpdate(cb: (u: UpdateStatus) => void): () => void;
    };
  }
}
