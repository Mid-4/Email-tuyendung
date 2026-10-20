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
  accountEmail: string;
  companyName: string;
  senderName: string;
  address: string;
  hotline: string;
  defaultTime: string;
  delayMs: number;
  templates: Template[];
}

export type SettingsPatch = Partial<Omit<Settings, 'hasClientSecret' | 'loggedIn' | 'accountEmail' | 'templates'>> & {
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

declare global {
  interface Window {
    api: {
      getSettings(): Promise<Settings>;
      saveSettings(patch: SettingsPatch): Promise<Settings>;
      saveTemplates(t: Template[]): Promise<Settings>;
      resetTemplates(): Promise<Settings>;
      login(): Promise<Settings>;
      logout(): Promise<Settings>;
      sendMails(mails: OutMail[]): Promise<MailResult[]>;
      cancelSend(): Promise<void>;
      openExternal(url: string): Promise<void>;
      onProgress(cb: (p: Progress) => void): () => void;
      onAuthExpired(cb: () => void): () => void;
    };
  }
}
