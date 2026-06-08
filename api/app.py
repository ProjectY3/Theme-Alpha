"""Theme Alpha FastAPI 应用入口"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from theme_alpha.api.routers import themes, market, signals, stocks, reports, assistant

app = FastAPI(
    title="Theme Alpha API",
    description="主题轮动选股系统 API",
    version="1.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(themes.router, prefix="/themes", tags=["themes"])
app.include_router(market.router, prefix="/market", tags=["market"])
app.include_router(signals.router, prefix="/signals", tags=["signals"])
app.include_router(stocks.router, prefix="/stocks", tags=["stocks"])
app.include_router(reports.router, prefix="/daily-report", tags=["reports"])
app.include_router(assistant.router, prefix="/assistant", tags=["assistant"])


@app.get("/health")
def health_check():
    return {"status": "ok"}
