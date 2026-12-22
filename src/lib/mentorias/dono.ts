/** Conta do criador (mentoria-scheduler/src/lib/owner.ts): sempre admin, ninguém tira o acesso por tela nenhuma. */
export const OWNER_USER_ID = "b7ed805b-ebfc-40d3-aef4-8db8eac475ad";
export const OWNER_EMAIL = "luizflaviorubatino10@gmail.com";
export const OWNER_MSG = "Essa é a conta do criador do sistema — ela é sempre admin e não pode ser removida.";
export const isOwner = (p: { id?: string | null; user_id?: string | null; email?: string | null }) =>
  p.id === OWNER_USER_ID || p.user_id === OWNER_USER_ID || p.email?.trim().toLowerCase() === OWNER_EMAIL;
