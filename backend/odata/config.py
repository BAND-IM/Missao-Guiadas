"""config.py: credenciais do Datasphere, lidas de backend/.env (local) ou dos Secrets (GitHub Actions).

DATASPHERE_ENV_FILE permite apontar para um .env que já existe em outra pasta, sem copiar a senha.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv


class ErroConfiguracao(Exception):
    """Falta alguma credencial."""


@dataclass(frozen=True)
class Config:
    tenant_url: str
    token_url: str
    client_id: str
    client_secret: str
    space: str
    timeout: int

    @property
    def url_analitica(self) -> str:
        return f"{self.tenant_url}/api/v1/datasphere/consumption/analytical/{self.space}"


def _ler(nome: str) -> str:
    valor = (os.getenv(nome) or "").strip()
    if not valor:
        raise ErroConfiguracao(f"{nome} não está preenchida. Local: backend/.env (modelo em .env.example). "
                               "GitHub: Settings > Secrets and variables > Actions.")
    return valor


@lru_cache(maxsize=1)
def carregar_config() -> Config:
    load_dotenv(os.getenv("DATASPHERE_ENV_FILE") or Path(__file__).resolve().parent.parent / ".env", override=False)
    return Config(tenant_url=_ler("DATASPHERE_TENANT_URL").rstrip("/"), token_url=_ler("DATASPHERE_TOKEN_URL"),
                  client_id=_ler("DATASPHERE_CLIENT_ID"), client_secret=_ler("DATASPHERE_CLIENT_SECRET"),
                  space=(os.getenv("DATASPHERE_SPACE") or "DW_BND_COM_SAP").strip(),
                  timeout=int(os.getenv("ODATA_TIMEOUT") or 180))
