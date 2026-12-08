import { Request, Response, NextFunction } from "express";
import { AppError } from "../errors/AppError";
import { promoverSchema } from "../schemas/cadastro.schema";
import { createAdminDeppi, revogarCargo } from "../services/admin.service";

export async function createAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = promoverSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ msg: "Dados Inválidos", erros: parsed.error.issues });
      return;
    }
    let user;
    if (parsed.data.cargo === "ADMIN") {
      user = await createAdminDeppi(parsed.data, parsed.data.cargo);
    } else if (parsed.data.cargo === "DEPPI") {
      user = await createAdminDeppi(parsed.data, parsed.data.cargo);
    }
    res.status(201).json({
      msg: `${parsed.data.cargo} criado`,
      usuario: {
        id: user?.id,
        nome: user?.nome,
        email: user?.emailInstitucional,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function removerCargo(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const solicitanteId = req.user?.userId;
    if (!solicitanteId) {
      throw new AppError("Usuário não autenticado.", 401);
    }

    const parsed = promoverSchema.safeParse(req.params);
    if (!parsed.success) {
      res.status(400).json({
        mensagem: "Parâmetros inválidos.",
        erros: parsed.error.issues.map((erro) => ({
          campo: erro.path.join("."),
          mensagem: erro.message,
        })),
      });
      return;
    }

    const usuario = await revogarCargo(solicitanteId, parsed.data);
    res.status(200).json({ mensagem: "Remoção processada.", usuario });
  } catch (error) {
    if (error instanceof AppError) {
      next(error);
      return;
    }

    console.error("Erro ao remover cargo:", error);
    next(new AppError("Não foi possível remover o cargo.", 500));
  }
}
