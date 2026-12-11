import { logger } from "@/lib/logger";

/**
 * Adaptador de notificações. Na demonstração, apenas registra o evento (sem dados pessoais nem tokens)
 * e o administrador copia o link de convite exibido na tela.
 * DEPENDE DE CONFIGURAÇÃO EXTERNA: envio real por e-mail exige implementar um adaptador SMTP/API
 * (ex.: provedor transacional) e credenciais por ambiente. Não incluído nesta entrega.
 */
export type Notification =
  | { type: "invite.created"; orgId: string; inviteId: string }
  | { type: "entry.returned"; orgId: string; entryId: string }
  | { type: "measurement.published"; orgId: string; measurementId: string };

export interface Notifier {
  send(n: Notification): Promise<void>;
}

class LogNotifier implements Notifier {
  async send(n: Notification) {
    logger.info("notification.queued", { type: n.type, orgId: n.orgId });
  }
}

let current: Notifier = new LogNotifier();
export const notifier = () => current;
export function setNotifier(n: Notifier) {
  current = n;
}
