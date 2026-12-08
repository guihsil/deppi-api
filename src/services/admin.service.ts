import { Prisma } from "../../generated/prisma/client";
import { AppError } from "../errors/AppError";
import { prisma } from "../lib/prisma";
import type { PromoverInput } from "../schemas/cadastro.schema";
import { RbacService } from "./rbac.service";
import { usuarioListagemSelect } from "./user.service";

type UserType = PromoverInput["cargo"];

const rbacService = new RbacService();
const MAX_TENTATIVAS_REVOGACAO = 3;

// Admin/Deppi nãoé um usuário novo, mas sim um cargo
// Então essa função adiciona esse cargo
export async function createAdminDeppi(
  data: PromoverInput,
  userType: UserType,
) {
  const userId = data.id!;
  let updateToAdmin;
  if (userType === "ADMIN") {
    updateToAdmin = await prisma.usuario.update({
      where: { id: userId },
      data: { cargos: { connect: { id: 4 } } },
    });
  } else if (userType === "DEPPI") {
    updateToAdmin = await prisma.usuario.update({
      where: { id: userId },
      data: { cargos: { connect: { id: 3 } } },
    });
  }
  return updateToAdmin;
}

export async function revogarCargo(solicitanteId: string, { id, cargo }: PromoverInput) {
  for (let tentativa = 1; ; tentativa++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const permissoes = await rbacService.obterPermissoes(solicitanteId, tx);
        if (!permissoes.includes("ADMIN")) {
          throw new AppError("Você não tem permissão para esta ação.", 403);
        }

        const usuario = await tx.usuario.findUnique({
          where: { id },
          select: {
            ...usuarioListagemSelect,
            cargos: {
              select: {
                ...usuarioListagemSelect.cargos.select,
                id: true,
                permissoes: { where: { permissao: "ADMIN" }, select: { id: true } },
              },
            },
          },
        });

        if (!usuario) throw new AppError("Usuário não encontrado.", 404);

        const cargosParaRemover = usuario.cargos.filter((vinculo) => vinculo.cargo === cargo);
        if (cargosParaRemover.length === 0) {
          return { ...usuario, cargos: usuario.cargos.map(({ cargo }) => ({ cargo })) };
        }

        const usuarioAtualizado = await tx.usuario.update({
          where: { id },
          data: { cargos: { disconnect: cargosParaRemover.map(({ id }) => ({ id })) } },
          select: usuarioListagemSelect,
        });

        if (cargosParaRemover.some(({ permissoes }) => permissoes.length > 0)) {
          // A contagem na mesma transação protege a última conta em remoções simultâneas.
          const totalAdministradores = await tx.usuario.count({
            where: { cargos: { some: { permissoes: { some: { permissao: "ADMIN" } } } } },
          });

          if (totalAdministradores === 0) {
            throw new AppError("O sistema precisa manter ao menos uma conta com a permissão ADMIN.", 409);
          }
        }

        return usuarioAtualizado;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (!ehConflitoDeTransacao(error)) throw error;

      if (tentativa === MAX_TENTATIVAS_REVOGACAO) {
        throw new AppError("Houve uma alteração simultânea. Recarregue a lista e tente novamente.", 409);
      }
    }
  }
}

function ehConflitoDeTransacao(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2034";
  }

  // Um conflito no commit pode chegar diretamente do adaptador PostgreSQL.
  const causa = error instanceof Error && error.name === "DriverAdapterError" ? error.cause : null;
  return typeof causa === "object" && causa !== null
    && "kind" in causa && causa.kind === "TransactionWriteConflict";
}
