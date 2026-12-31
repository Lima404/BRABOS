/**
 * O perfil em uso (0052): a mesma conta pode ser dona de uma barbearia e
 * barbeiro em outra.
 *
 * O cookie só ESCOLHE. Quem confere se o vínculo existe é o banco, em
 * `barbeiro_da_sessao()`: um valor inventado aqui não abre nada.
 */
export const COOKIE_PERFIL = "barbos-perfil";

/** O valor é `barbearia` ou o id do barbeiro. Outra coisa não vai ao banco. */
const VALIDO = /^(barbearia|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

export function perfilValido(valor: unknown): valor is string {
  return typeof valor === "string" && VALIDO.test(valor);
}

export function opcoesDoPerfil(valor: string | undefined) {
  return perfilValido(valor)
    ? { global: { headers: { "x-barbos-perfil": valor } } }
    : {};
}

export const opcoesDoCookieDePerfil = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
} as const;
