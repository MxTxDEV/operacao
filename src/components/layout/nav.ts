import type { Role } from "@/generated/prisma/enums";

export type NavItem = { href: string; label: string; mobile?: boolean; icon: string };

export function navFor(role: Role): NavItem[] {
  const home: NavItem = { href: "/painel", label: "Início", mobile: true, icon: "⌂" };
  switch (role) {
    case "OPERATOR":
      return [home, { href: "/apontamentos/novo", label: "Novo apontamento", mobile: true, icon: "+" }, { href: "/apontamentos", label: "Meus apontamentos", mobile: true, icon: "≡" }];
    case "MANAGER":
      return [
        home,
        { href: "/aprovacoes", label: "Aprovações", mobile: true, icon: "✓" },
        { href: "/apontamentos", label: "Apontamentos", mobile: true, icon: "≡" },
        { href: "/cadastros/obras", label: "Obras", icon: "▦" },
        { href: "/relatorios", label: "Relatórios", mobile: true, icon: "▤" },
      ];
    case "FINANCE":
      return [
        home,
        { href: "/medicoes", label: "Medições", mobile: true, icon: "$" },
        { href: "/apontamentos", label: "Apontamentos", mobile: true, icon: "≡" },
        { href: "/cadastros/contratos", label: "Contratos", icon: "§" },
        { href: "/relatorios", label: "Relatórios", mobile: true, icon: "▤" },
      ];
    case "ADMIN":
      return [
        home,
        { href: "/apontamentos", label: "Apontamentos", mobile: true, icon: "≡" },
        { href: "/medicoes", label: "Medições", icon: "$" },
        { href: "/cadastros/clientes", label: "Clientes", icon: "☺" },
        { href: "/cadastros/contratos", label: "Contratos", mobile: true, icon: "§" },
        { href: "/cadastros/obras", label: "Obras", icon: "▦" },
        { href: "/cadastros/equipamentos", label: "Equipamentos", icon: "⚙" },
        { href: "/configuracoes/membros", label: "Membros", mobile: true, icon: "☰" },
        { href: "/configuracoes/empresa", label: "Empresa", icon: "◫" },
        { href: "/auditoria", label: "Auditoria", icon: "⌕" },
        { href: "/relatorios", label: "Relatórios", icon: "▤" },
      ];
    case "CLIENT":
      return [home, { href: "/medicoes", label: "Medições", mobile: true, icon: "$" }];
  }
}
