"""Composició de l'API (T07.2).

Arrel de composició: cableja el router de salut, el CORS i els handlers que
converteixen qualsevol error a la forma del contracte `{ code, message,
details? }` (docs/api.md §5). **No conté regles de negoci**: les regles viuen
als serveis, i aquest mòdul només decideix com es transformen els errors.
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import STORAGE_FIRESTORE, load_app_settings
from app.data.seed import build_seed
from app.middleware import SimulationMiddleware, load_simulation_settings
from app.repositories.atomic import MemoryAtomic
from app.routers import (
    account,
    analysis,
    auth,
    auto_contribution,
    budgets,
    dev,
    exchanges,
    health,
    home,
    money_requests,
    movements,
    pots,
    profile,
    profile_notifications,
    profile_password,
    split_expenses,
    subaccounts,
    topups,
    transfers,
    users,
    xp,
)
from app.services.errors import (
    ERROR_MESSAGES,
    ERROR_STATUS,
    INTERNAL_ERROR,
    VALIDATION_ERROR,
    ApiError,
    error_body,
)

logger = logging.getLogger("evolt")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    if app.state.settings.storage == STORAGE_FIRESTORE:
        # Firestore (TR01.1): les dades es conserven entre reinicis; el seed
        # només s'escriu si la base de dades és buida. Importat aquí perquè amb
        # STORAGE=memory l'app no carregui cap llibreria de Google.
        from app.data.firestore import create_client
        from app.data.firestore_seed import ensure_seeded
        from app.repositories.atomic import FirestoreAtomic

        client = create_client(app.state.settings.firestore_project_id)
        ensure_seeded(client)
        app.state.firestore = client
        app.state.atomic = FirestoreAtomic(client)
    else:
        # Es reconstrueix a cada arrencada: així cada `with TestClient(...)` rep un
        # seed net i els tests no depenen de l'ordre en què s'executen.
        app.state.seed = build_seed()
        app.state.atomic = MemoryAtomic()
    yield


class ContractExceptionMiddleware(BaseHTTPMiddleware):
    """Converteix excepcions inesperades en INTERNAL_ERROR dins del CORS.

    Els handlers registrats amb ``@app.exception_handler`` viuen a
    ``ExceptionMiddleware``, que queda per fora de ``CORSMiddleware``; per això
    una 500 no portava ``Access-Control-Allow-Origin``. Aquest middleware
    captura l'excepció *abans* que surti i deixa que el CORS (extern) hi
    afegeixi la capçalera. Els errors de contracte coneguts es re-llancen
    perquè els tractin els handlers habituals.
    """

    async def dispatch(self, request, call_next):
        try:
            return await call_next(request)
        except (ApiError, RequestValidationError, StarletteHTTPException):
            raise
        except Exception:  # noqa: BLE001
            logger.exception(
                "Error inesperat a %s %s", request.method, request.url.path
            )
            return JSONResponse(
                status_code=ERROR_STATUS[INTERNAL_ERROR],
                content=error_body(
                    INTERNAL_ERROR, ERROR_MESSAGES[INTERNAL_ERROR], None
                ),
            )


def _register_error_handlers(app: FastAPI) -> None:
    """Registra els quatre handlers del contracte (docs/api.md §5)."""

    @app.exception_handler(ApiError)
    async def handle_api_error(request: Request, exc: ApiError) -> JSONResponse:
        return JSONResponse(
            status_code=ERROR_STATUS[exc.code],
            content=error_body(exc.code, exc.message, exc.details),
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        # El detall de quin camp ha fallat és per als logs, mai per al client:
        # el contracte no el publica en aquest error. Sense el valor rebut
        # (`input`): podria ser una contrasenya, i no ha de sortir mai als logs
        # (docs/api.md §8.4).
        failures = [
            {key: error[key] for key in ("loc", "type", "msg") if key in error}
            for error in exc.errors()
        ]
        logger.warning("Petició invàlida: %s", failures)
        return JSONResponse(
            status_code=ERROR_STATUS[VALIDATION_ERROR],
            content=error_body(
                VALIDATION_ERROR, ERROR_MESSAGES[VALIDATION_ERROR], None
            ),
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(
        request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        # El contracte només defineix dos cubells d'estat HTTP i el frontend
        # només decideix amb `code`: 422 VALIDATION_ERROR i 500 INTERNAL_ERROR.
        # Un 422 explícit s'hi queda; qualsevol altre estat (404, 405, ...)
        # es converteix en INTERNAL_ERROR. Invariant: VALIDATION_ERROR ↔ 422,
        # INTERNAL_ERROR ↔ 500.
        if exc.status_code == 422:
            return JSONResponse(
                status_code=ERROR_STATUS[VALIDATION_ERROR],
                content=error_body(
                    VALIDATION_ERROR, ERROR_MESSAGES[VALIDATION_ERROR], None
                ),
            )
        return JSONResponse(
            status_code=ERROR_STATUS[INTERNAL_ERROR],
            content=error_body(
                INTERNAL_ERROR, ERROR_MESSAGES[INTERNAL_ERROR], None
            ),
        )

    @app.exception_handler(Exception)
    async def handle_unexpected(request: Request, exc: Exception) -> JSONResponse:
        # El traceback i el text de l'excepció només van als logs del servidor:
        # el client rep sempre el missatge segur del contracte.
        logger.exception(
            "Error inesperat a %s %s", request.method, request.url.path
        )
        return JSONResponse(
            status_code=ERROR_STATUS[INTERNAL_ERROR],
            content=error_body(
                INTERNAL_ERROR, ERROR_MESSAGES[INTERNAL_ERROR], None
            ),
        )


def create_app() -> FastAPI:
    """Fabriquen una aplicació nova. Els tests la fan servir per afegir-hi
    rutes de proves sense tocar la instància de producció."""
    app = FastAPI(title="F3-Evolt API", lifespan=lifespan)
    app_settings = load_app_settings()
    # `current_user_id` hi llegeix `allow_x_user_id` (docs/api.md §8.2).
    app.state.settings = app_settings
    # Ordre de middleware (afegits de dins cap a fora; el darrer afegit és el
    # més extern):
    #   1. ContractExceptionMiddleware (intern): captura excepcions i les
    #      converteix en INTERNAL_ERROR abans de sortir.
    #   2. SimulationMiddleware (T08.2): aplica retard/errors simulats a
    #      cada petició; llegeix l'entorn un cop aquí perquè els tests puguin
    #      fixar-lo abans de crear l'app. Amb les variables buides o sense
    #      definir no altera cap resposta.
    #   3. CORSMiddleware (extern): afegeix Access-Control-Allow-Origin a
    #      qualsevol resposta, incloses les 500 dels dos nivells anteriors.
    app.add_middleware(ContractExceptionMiddleware)
    settings = load_simulation_settings()
    app.add_middleware(SimulationMiddleware, settings=settings)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(app_settings.frontend_origins),
        # Mètodes i capçaleres explícits = autodocumentats contra l'apiClient
        # del frontend; sense credencials perquè el token viatja a la capçalera
        # `Authorization` (T03.1), no en una cookie. Si el frontend comença a
        # enviar una capçalera nova, s'ha d'afegir aquí o el navegador la
        # bloquejarà.
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "Authorization", "X-User-Id"],
    )
    # El prefix /api es declara un sol cop aquí; els routers declaren rutes
    # relatives (docs/api.md §4).
    app.include_router(health.router, prefix="/api")
    app.include_router(home.router, prefix="/api")
    app.include_router(movements.router, prefix="/api")
    app.include_router(topups.router, prefix="/api")
    app.include_router(auth.router, prefix="/api")
    app.include_router(pots.router, prefix="/api")
    app.include_router(users.router, prefix="/api")
    app.include_router(money_requests.router, prefix="/api")
    app.include_router(split_expenses.router, prefix="/api")
    app.include_router(subaccounts.router, prefix="/api")
    app.include_router(exchanges.router, prefix="/api")
    app.include_router(transfers.router, prefix="/api")
    app.include_router(account.router, prefix="/api")
    app.include_router(profile.router, prefix="/api")
    app.include_router(analysis.router, prefix="/api")
    app.include_router(budgets.router, prefix="/api")
    app.include_router(auto_contribution.router, prefix="/api")
    app.include_router(xp.router, prefix="/api")
    app.include_router(profile_password.router, prefix="/api")
    app.include_router(profile_notifications.router, prefix="/api")
    # Eines de desenvolupament: fora quan ENABLE_DEV_ROUTES=false (desplegament).
    if app_settings.dev_routes_enabled:
        app.include_router(dev.router, prefix="/api")
        app.include_router(account.dev_router, prefix="/api")
    # La bústia té el seu interruptor (ENABLE_DEV_OUTBOX) i, al desplegament, clau (§8.12).
    if app_settings.dev_outbox_enabled:
        app.include_router(dev.outbox_router, prefix="/api")
    _register_error_handlers(app)
    return app


# Per a `uvicorn app.main:app --reload`.
app = create_app()
