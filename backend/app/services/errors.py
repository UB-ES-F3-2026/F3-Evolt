"""Codis d'error del contracte i excepció del servei (T07.2).

Aquest mòdul és pur Python: no importa FastAPI ni cap HTTP. La taula de la
secció 5 de docs/api.md viu aquí una sola vegada (codis, estat HTTP i missatge
per defecte en català). Els serveis aixequen `ApiError` amb un codi estable,
i `app/main.py` el converteix a la resposta `{ code, message, details? }`.

Es permet substituir el missatge perquè els missatges del contracte són
orientatius: p. ex. T09 pot dir "Avui encara pots recarregar X €" en lloc del
missatge per defecte del `DAILY_LIMIT_EXCEEDED`.
"""

INVALID_AMOUNT = "INVALID_AMOUNT"
AMOUNT_OVER_LIMIT = "AMOUNT_OVER_LIMIT"
DAILY_LIMIT_EXCEEDED = "DAILY_LIMIT_EXCEEDED"
VALIDATION_ERROR = "VALIDATION_ERROR"
INTERNAL_ERROR = "INTERNAL_ERROR"
# Accés (docs/api.md §5 i §8.14). La resta de codis d'accés arriben amb les seves tasques.
WEAK_PASSWORD = "WEAK_PASSWORD"
ALREADY_REGISTERED = "ALREADY_REGISTERED"
INVALID_CREDENTIALS = "INVALID_CREDENTIALS"
ACCOUNT_NOT_VERIFIED = "ACCOUNT_NOT_VERIFIED"
UNAUTHENTICATED = "UNAUTHENTICATED"
ACCOUNT_LOCKED = "ACCOUNT_LOCKED"
SESSION_EXPIRED = "SESSION_EXPIRED"
RESET_LINK_EXPIRED = "RESET_LINK_EXPIRED"
INVALID_CODE = "INVALID_CODE"
CODE_EXPIRED = "CODE_EXPIRED"
TOO_MANY_ATTEMPTS = "TOO_MANY_ATTEMPTS"
# Editar el perfil (docs/api.md §22.8).
INVALID_NAME = "INVALID_NAME"
SAME_IDENTIFIER = "SAME_IDENTIFIER"
# Estalvi (docs/api.md §5, §9.7 i §11.5).
INVALID_POT_NAME = "INVALID_POT_NAME"
INVALID_TARGET = "INVALID_TARGET"
INSUFFICIENT_BALANCE = "INSUFFICIENT_BALANCE"
POT_NOT_FOUND = "POT_NOT_FOUND"
INSUFFICIENT_POT_BALANCE = "INSUFFICIENT_POT_BALANCE"
# Moviments (docs/api.md §5 i §10.6).
MOVEMENT_NOT_FOUND = "MOVEMENT_NOT_FOUND"
INVALID_DESCRIPTION = "INVALID_DESCRIPTION"
# Categories (docs/api.md §5 i §18.10).
CATEGORY_NOT_ALLOWED = "CATEGORY_NOT_ALLOWED"
# Multidivisa (docs/api.md §5 i §12.10).
CURRENCY_NOT_SUPPORTED = "CURRENCY_NOT_SUPPORTED"
CURRENCY_EXISTS = "CURRENCY_EXISTS"
SUBACCOUNT_NOT_FOUND = "SUBACCOUNT_NOT_FOUND"
MAIN_ACCOUNT_NOT_DELETABLE = "MAIN_ACCOUNT_NOT_DELETABLE"
SUBACCOUNT_NOT_EMPTY = "SUBACCOUNT_NOT_EMPTY"
SAME_CURRENCY = "SAME_CURRENCY"
AMOUNT_TOO_SMALL = "AMOUNT_TOO_SMALL"
# Pagaments (docs/api.md §5 i §13.8).
RECIPIENT_NOT_FOUND = "RECIPIENT_NOT_FOUND"
SELF_TRANSFER = "SELF_TRANSFER"
TRANSFER_LIMIT_EXCEEDED = "TRANSFER_LIMIT_EXCEEDED"
# Pagaments en divisa (docs/api.md §5 i §21.9).
INSUFFICIENT_SUBACCOUNT_BALANCE = "INSUFFICIENT_SUBACCOUNT_BALANCE"
# Aixequat per POST /api/transfers amb source: "main" quan el charge recalculat
# ja no coincideix amb l'expectedCharge (US-42, §21.3 pas 8). El
# details.quote porta la cotització fresca de §21.2.
QUOTE_CHANGED = "QUOTE_CHANGED"
# Sol·licituds (docs/api.md §5 i §14.7).
SELF_REQUEST = "SELF_REQUEST"
INVALID_CONCEPT = "INVALID_CONCEPT"
REQUEST_NOT_FOUND = "REQUEST_NOT_FOUND"
REQUEST_NOT_PENDING = "REQUEST_NOT_PENDING"
# Despeses dividides (docs/api.md §5 i §17.8).
INVALID_SHARE = "INVALID_SHARE"
SHARES_DO_NOT_MATCH = "SHARES_DO_NOT_MATCH"
SPLIT_NOT_FOUND = "SPLIT_NOT_FOUND"
PART_NOT_FOUND = "PART_NOT_FOUND"
PART_NOT_RESENDABLE = "PART_NOT_RESENDABLE"
# Aportació automàtica (docs/api.md §5 i §19.9).
AUTO_CONTRIBUTION_EXISTS = "AUTO_CONTRIBUTION_EXISTS"
AUTO_CONTRIBUTION_NOT_FOUND = "AUTO_CONTRIBUTION_NOT_FOUND"
# Perfil (docs/api.md §22.8).
WRONG_CURRENT_PASSWORD = "WRONG_CURRENT_PASSWORD"
SAME_PASSWORD = "SAME_PASSWORD"
TOO_MANY_PASSWORD_ATTEMPTS = "TOO_MANY_PASSWORD_ATTEMPTS"
# Guardioles compartides (docs/api.md §5 i §23.10).
TOO_MANY_MEMBERS = "TOO_MANY_MEMBERS"
INVALID_INVITEES = "INVALID_INVITEES"
INVITATION_NOT_FOUND = "INVITATION_NOT_FOUND"
WITHDRAWAL_OVER_CONTRIBUTION = "WITHDRAWAL_OVER_CONTRIBUTION"
CREATOR_CANNOT_LEAVE = "CREATOR_CANNOT_LEAVE"
AUTO_CONTRIBUTION_NOT_ALLOWED = "AUTO_CONTRIBUTION_NOT_ALLOWED"

# Codi d'error → estat HTTP de la resposta.
ERROR_STATUS: dict[str, int] = {
    INVALID_AMOUNT: 422,
    AMOUNT_OVER_LIMIT: 422,
    DAILY_LIMIT_EXCEEDED: 422,
    VALIDATION_ERROR: 422,
    INTERNAL_ERROR: 500,
    WEAK_PASSWORD: 422,
    ALREADY_REGISTERED: 409,
    INVALID_CREDENTIALS: 401,
    ACCOUNT_NOT_VERIFIED: 403,
    UNAUTHENTICATED: 401,
    ACCOUNT_LOCKED: 423,
    SESSION_EXPIRED: 401,
    RESET_LINK_EXPIRED: 422,
    INVALID_CODE: 422,
    CODE_EXPIRED: 422,
    TOO_MANY_ATTEMPTS: 429,
    INVALID_NAME: 422,
    SAME_IDENTIFIER: 422,
    INVALID_POT_NAME: 422,
    INVALID_TARGET: 422,
    INSUFFICIENT_BALANCE: 422,
    POT_NOT_FOUND: 404,
    INSUFFICIENT_POT_BALANCE: 422,
    MOVEMENT_NOT_FOUND: 404,
    INVALID_DESCRIPTION: 422,
    CATEGORY_NOT_ALLOWED: 422,
    CURRENCY_NOT_SUPPORTED: 422,
    CURRENCY_EXISTS: 422,
    SUBACCOUNT_NOT_FOUND: 404,
    MAIN_ACCOUNT_NOT_DELETABLE: 422,
    SUBACCOUNT_NOT_EMPTY: 422,
    SAME_CURRENCY: 422,
    AMOUNT_TOO_SMALL: 422,
    RECIPIENT_NOT_FOUND: 404,
    SELF_TRANSFER: 422,
    TRANSFER_LIMIT_EXCEEDED: 422,
    INSUFFICIENT_SUBACCOUNT_BALANCE: 422,
    QUOTE_CHANGED: 409,
    SELF_REQUEST: 422,
    INVALID_CONCEPT: 422,
    REQUEST_NOT_FOUND: 404,
    REQUEST_NOT_PENDING: 422,
    INVALID_SHARE: 422,
    SHARES_DO_NOT_MATCH: 422,
    SPLIT_NOT_FOUND: 404,
    PART_NOT_FOUND: 404,
    PART_NOT_RESENDABLE: 422,
    AUTO_CONTRIBUTION_EXISTS: 409,
    AUTO_CONTRIBUTION_NOT_FOUND: 404,
    WRONG_CURRENT_PASSWORD: 422,
    SAME_PASSWORD: 422,
    TOO_MANY_PASSWORD_ATTEMPTS: 401,
    TOO_MANY_MEMBERS: 422,
    INVALID_INVITEES: 422,
    INVITATION_NOT_FOUND: 404,
    WITHDRAWAL_OVER_CONTRIBUTION: 422,
    CREATOR_CANNOT_LEAVE: 422,
    AUTO_CONTRIBUTION_NOT_ALLOWED: 422,
}

# Missatge per defecte de cada codi (docs/api.md §5). El contracte els marca
# com a orientatius, així que un servei pot passar-ne un de propi.
ERROR_MESSAGES: dict[str, str] = {
    INVALID_AMOUNT: "L'import ha de ser més gran que 0.",
    AMOUNT_OVER_LIMIT: "L'import màxim per recàrrega és de 500,00 €.",
    DAILY_LIMIT_EXCEEDED: "Has superat el límit diari de recàrrega.",
    VALIDATION_ERROR: "Les dades de la petició no són vàlides.",
    INTERNAL_ERROR: "S'ha produït un error inesperat. Torna-ho a provar més tard.",
    WEAK_PASSWORD: "La contrasenya ha de tenir 8 caràcters, una majúscula i un número.",
    ALREADY_REGISTERED: "Aquest email o telèfon ja té un compte.",
    INVALID_CREDENTIALS: "L'email, el telèfon o la contrasenya no són correctes.",
    ACCOUNT_NOT_VERIFIED: "Has de verificar el compte abans d'iniciar sessió.",
    UNAUTHENTICATED: "Cal iniciar sessió.",
    ACCOUNT_LOCKED: "Compte bloquejat durant 15 minuts.",
    SESSION_EXPIRED: "La sessió s'ha tancat per inactivitat.",
    RESET_LINK_EXPIRED: "Aquest enllaç ha caducat.",
    # El mateix text per a incorrecte i caducat: la US-02 no els distingeix.
    INVALID_CODE: "El codi no és correcte o ha caducat.",
    CODE_EXPIRED: "El codi no és correcte o ha caducat.",
    TOO_MANY_ATTEMPTS: "Has fet massa intents. Demana un codi nou.",
    # Textos literals de la US-36 (§22.8).
    INVALID_NAME: "El nom no pot estar buit.",
    SAME_IDENTIFIER: "Aquest ja és el teu email o telèfon.",
    INVALID_POT_NAME: "El nom de la guardiola no pot estar buit.",
    INVALID_TARGET: "L'objectiu ha de ser més gran que 0.",
    # Text únic per a aportació, enviament i canvi (P85 de la #196, decisió del PO).
    INSUFFICIENT_BALANCE: "No tens prou saldo.",
    POT_NOT_FOUND: "No s'ha trobat la guardiola.",
    INSUFFICIENT_POT_BALANCE: "La guardiola no té prou saldo per aquesta retirada.",
    MOVEMENT_NOT_FOUND: "No s'ha trobat el moviment.",
    INVALID_DESCRIPTION: "Explica què passa amb el moviment (com a màxim 500 caràcters).",
    CATEGORY_NOT_ALLOWED: "Aquest moviment no té categoria.",
    # Textos literals de la US-25.
    CURRENCY_NOT_SUPPORTED: "Aquesta divisa no és a la llista de divises disponibles.",
    CURRENCY_EXISTS: "Ja tens un subcompte en aquesta divisa.",
    # Decisió del PO (#193).
    SUBACCOUNT_NOT_FOUND: "No s'ha trobat el subcompte.",
    # Textos literals de la US-26.
    MAIN_ACCOUNT_NOT_DELETABLE: "El compte en euros no es pot eliminar.",
    SUBACCOUNT_NOT_EMPTY: "Només pots eliminar un subcompte amb saldo 0.",
    # Text de la pantalla (PR #180), decisió del PO.
    SAME_CURRENCY: "Origen i destí no poden ser el mateix subcompte.",
    # Text literal de la US-27.
    AMOUNT_TOO_SMALL: "L'import és massa petit per canviar.",
    RECIPIENT_NOT_FOUND: "No hem trobat aquest destinatari.",
    # Textos de la US-14 i de §13.5 i §13.8.
    SELF_TRANSFER: "No et pots enviar diners a tu mateix.",
    TRANSFER_LIMIT_EXCEEDED: "Has superat el límit diari d'enviament.",
    # Text de la US-28 (criteri 4). El servei hi posa sempre la divisa del pagament
    # («No tens prou saldo en USD.»); aquest és només el valor per defecte.
    INSUFFICIENT_SUBACCOUNT_BALANCE: "No tens prou saldo en aquesta divisa.",
    QUOTE_CHANGED: "El tipus de canvi ha canviat. Revisa l'import.",
    SELF_REQUEST: "No et pots demanar diners a tu mateix.",
    INVALID_CONCEPT: "El concepte ha de tenir entre 1 i 140 caràcters.",
    REQUEST_NOT_FOUND: "Aquesta sol·licitud ja no existeix.",
    REQUEST_NOT_PENDING: "Només es poden cancel·lar les sol·licituds pendents.",
    # Textos de la US-30 i la US-31 (§17.8).
    INVALID_SHARE: "Cada part ha de ser més gran que 0.",
    SHARES_DO_NOT_MATCH: "La suma de les parts ha de ser igual al total.",
    SPLIT_NOT_FOUND: "No hem trobat aquesta despesa dividida.",
    PART_NOT_FOUND: "Aquest usuari no forma part de la despesa.",
    PART_NOT_RESENDABLE: "Només es pot tornar a enviar una part rebutjada o caducada.",
    AUTO_CONTRIBUTION_EXISTS: "Aquesta guardiola ja té una aportació automàtica.",
    AUTO_CONTRIBUTION_NOT_FOUND: "Aquesta guardiola no té cap aportació automàtica.",
    # Textos de la US-37 (§22.8); el del 5è error, decisió del PO a la PR #382.
    WRONG_CURRENT_PASSWORD: "La contrasenya actual no és correcta.",
    SAME_PASSWORD: "La contrasenya nova ha de ser diferent de l'actual.",
    TOO_MANY_PASSWORD_ATTEMPTS: "La sessió s'ha tancat per massa intents.",
    # Textos de §23.6 i §23.10.
    TOO_MANY_MEMBERS: "Una guardiola compartida pot tenir com a màxim 5 membres.",
    INVALID_INVITEES: "Revisa els convidats.",
    INVITATION_NOT_FOUND: "Aquesta invitació ja no existeix.",
    WITHDRAWAL_OVER_CONTRIBUTION: "Només pots retirar el que has aportat.",
    CREATOR_CANNOT_LEAVE: "Qui ha creat la guardiola no la pot abandonar.",
    AUTO_CONTRIBUTION_NOT_ALLOWED: "Una guardiola compartida no pot tenir aportació automàtica.",
}


def error_body(
    code: str,
    message: str,
    details: dict[str, object] | None = None,
) -> dict[str, object]:
    """Construeix el cos d'error del contracte `{ code, message, details? }`.

    P6 (docs/api.md §5): la clau `details` mai no apareix buida ni null.
    """
    body: dict[str, object] = {"code": code, "message": message}
    if details:
        body["details"] = details
    return body


class ApiError(Exception):
    """Error de negoci amb el codi del contracte (docs/api.md §5).

    Els serveis la llencen amb un codi estable; `message` i `details` són
    opcionals. Sense `message` es fa servir el per defecte d'`ERROR_MESSAGES`.
    """

    def __init__(
        self,
        code: str,
        message: str | None = None,
        details: dict[str, object] | None = None,
    ) -> None:
        if code not in ERROR_STATUS:
            raise ValueError(f"Codi d'error fora del contracte: {code!r}")
        self.code = code
        self.message = message or ERROR_MESSAGES[code]
        self.details = details
        super().__init__(self.message)
