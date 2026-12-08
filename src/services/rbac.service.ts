import type { Prisma } from "../../generated/prisma/client";
import { prisma } from "../lib/prisma";

export class RbacService {
  async obterCargos(usuarioId: string): Promise<string[]> {
    const usuario = await prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        cargos: {
          select: { cargo: true },
        },
      },
    });

    return usuario?.cargos.map(({ cargo }) => cargo) ?? [];
  }

  async obterPermissoes(
    usuarioId: string,
    banco: Pick<Prisma.TransactionClient, "usuario"> = prisma,
  ): Promise<string[]> {
    const usuario = await banco.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        cargos: {
          select: {
            permissoes: {
              select: {
                permissao: true,
              },
            },
          },
        },
      },
    });

    if (!usuario) return [];

    const permissoesTotais: string[] = [];

    usuario.cargos.forEach((cargo) => {
      cargo.permissoes.forEach((p) => {
        permissoesTotais.push(p.permissao);
      });
    });

    return permissoesTotais;
  }
}
