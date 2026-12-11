/** Executado uma vez no boot do servidor (não na build): falha cedo se a configuração estiver inválida. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { env } = await import("./lib/env");
    env();
  }
}
