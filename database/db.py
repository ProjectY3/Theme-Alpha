"""SQLite数据库管理"""
import json
import sqlite3
from pathlib import Path

import pandas as pd

from theme_alpha.config import get_db_path


def get_connection() -> sqlite3.Connection:
    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    return sqlite3.connect(str(db_path))


def init_db():
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS stock_daily (
            code TEXT NOT NULL,
            name TEXT,
            date TEXT NOT NULL,
            open REAL,
            close REAL,
            high REAL,
            low REAL,
            volume REAL,
            amount REAL,
            change_pct REAL,
            turnover REAL,
            market_cap REAL,
            PRIMARY KEY (code, date)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS theme_index (
            theme TEXT NOT NULL,
            date TEXT NOT NULL,
            index_value REAL,
            change_pct REAL,
            PRIMARY KEY (theme, date)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS stock_scores (
            code TEXT NOT NULL,
            theme TEXT NOT NULL,
            date TEXT NOT NULL,
            name TEXT,
            correlation_score REAL,
            tech_score REAL,
            overlap_score REAL,
            value_score REAL,
            final_score REAL,
            rating TEXT,
            PRIMARY KEY (code, theme, date)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS signals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            signal_type TEXT NOT NULL,
            theme TEXT,
            code TEXT,
            name TEXT,
            date TEXT NOT NULL,
            content TEXT,
            level TEXT,
            extra TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            UNIQUE(signal_type, theme, code, date)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            channel TEXT NOT NULL,
            signal_id INTEGER,
            status TEXT DEFAULT 'pending',
            sent_at TEXT,
            response TEXT,
            FOREIGN KEY (signal_id) REFERENCES signals(id)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS market_status (
            date TEXT PRIMARY KEY,
            status TEXT NOT NULL,
            sh_change REAL,
            hs300_change REAL,
            zz500_change REAL,
            zz1000_change REAL,
            cyb_change REAL,
            detail TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS theme_strength (
            theme TEXT NOT NULL,
            date TEXT NOT NULL,
            momentum_score REAL,
            breadth_score REAL,
            volume_score REAL,
            strength_score REAL,
            rank INTEGER,
            PRIMARY KEY (theme, date)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS positions (
            code TEXT PRIMARY KEY,
            name TEXT,
            theme TEXT,
            entry_date TEXT,
            entry_price REAL,
            shares REAL,
            note TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS label_strength (
            date TEXT NOT NULL,
            theme TEXT NOT NULL,
            label TEXT NOT NULL,
            strength_score REAL,
            avg_change_pct REAL,
            up_ratio REAL,
            amount REAL,
            stock_count INTEGER,
            leader_codes TEXT,
            leader_names TEXT,
            confidence TEXT DEFAULT 'normal',
            PRIMARY KEY (date, theme, label)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS human_insights (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date TEXT NOT NULL,
            theme TEXT,
            author TEXT,
            title TEXT NOT NULL,
            content TEXT,
            source_type TEXT DEFAULT 'manual',
            view TEXT DEFAULT 'neutral',
            conviction INTEGER DEFAULT 3,
            impact_score REAL,
            related_labels TEXT,
            related_stocks TEXT,
            validity_days INTEGER DEFAULT 3,
            confidence TEXT DEFAULT 'normal',
            is_active INTEGER DEFAULT 1,
            created_at TEXT DEFAULT (datetime('now')),
            UNIQUE(date, theme, author, title)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS analyst_insights (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date TEXT NOT NULL,
            theme TEXT,
            analyst TEXT,
            title TEXT NOT NULL,
            content TEXT,
            theme_view TEXT DEFAULT 'neutral',
            theme_judgment TEXT,
            risk_tip TEXT,
            source_type TEXT DEFAULT 'manual',
            source_ref TEXT,
            conviction INTEGER DEFAULT 3,
            impact_score REAL,
            related_labels TEXT,
            related_stocks TEXT,
            metadata TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            UNIQUE(date, theme, analyst, title)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS news_signals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date TEXT NOT NULL,
            theme TEXT,
            title TEXT NOT NULL,
            source TEXT,
            url TEXT,
            published_at TEXT,
            sentiment TEXT,
            impact_score REAL,
            related_labels TEXT,
            related_stocks TEXT,
            reacted_status TEXT DEFAULT 'unknown',
            validity_days INTEGER DEFAULT 1,
            summary TEXT,
            implication TEXT,
            confidence TEXT DEFAULT 'normal',
            created_at TEXT DEFAULT (datetime('now')),
            UNIQUE(date, theme, title, source)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS execution_signals (
            date TEXT NOT NULL,
            theme TEXT NOT NULL,
            code TEXT NOT NULL,
            name TEXT,
            action TEXT NOT NULL,
            execution_score REAL,
            trend_score REAL,
            volume_score REAL,
            position_score REAL,
            risk_score REAL,
            close REAL,
            ma5 REAL,
            ma10 REAL,
            ma20 REAL,
            ma60 REAL,
            amount_ratio REAL,
            ma20_deviation REAL,
            gain_5d REAL,
            gain_20d REAL,
            reason TEXT,
            confidence TEXT DEFAULT 'normal',
            created_at TEXT DEFAULT (datetime('now')),
            PRIMARY KEY (date, theme, code)
        )
    """)


    cursor.execute("""
        CREATE TABLE IF NOT EXISTS alert_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date TEXT NOT NULL,
            theme TEXT,
            alert_type TEXT NOT NULL,
            severity TEXT DEFAULT 'info',
            code TEXT,
            name TEXT,
            title TEXT NOT NULL,
            content TEXT,
            reason TEXT,
            source TEXT,
            dedupe_key TEXT NOT NULL UNIQUE,
            payload TEXT,
            status TEXT DEFAULT 'new',
            created_at TEXT DEFAULT (datetime('now'))
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS assistant_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date TEXT NOT NULL,
            theme TEXT,
            session TEXT NOT NULL,
            priority TEXT DEFAULT 'info',
            title TEXT NOT NULL,
            body TEXT,
            action TEXT,
            reason TEXT,
            code TEXT,
            name TEXT,
            source TEXT DEFAULT 'system',
            dedupe_key TEXT NOT NULL UNIQUE,
            payload TEXT,
            status TEXT DEFAULT 'new',
            pushed_at TEXT,
            pushed_channel TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS backtest_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            theme TEXT NOT NULL,
            start_date TEXT,
            end_date TEXT,
            horizon_days INTEGER NOT NULL,
            total INTEGER DEFAULT 0,
            hit_rate REAL,
            avg_return_pct REAL,
            median_return_pct REAL,
            summary_json TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS backtest_outcomes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id INTEGER NOT NULL,
            signal_date TEXT NOT NULL,
            exit_date TEXT NOT NULL,
            theme TEXT NOT NULL,
            code TEXT NOT NULL,
            name TEXT,
            action TEXT NOT NULL,
            execution_score REAL,
            final_score REAL,
            rating TEXT,
            entry_close REAL,
            exit_close REAL,
            forward_return_pct REAL,
            is_hit INTEGER DEFAULT 0,
            reason TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (run_id) REFERENCES backtest_runs(id)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS post_market_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date TEXT NOT NULL,
            theme TEXT NOT NULL,
            pushed INTEGER DEFAULT 0,
            push_result TEXT,
            backtest_run_id INTEGER,
            digest_preview TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (backtest_run_id) REFERENCES backtest_runs(id)
        )
    """)

    cursor.execute("CREATE INDEX IF NOT EXISTS idx_stock_daily_date ON stock_daily(date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_theme_index_theme ON theme_index(theme, date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_stock_scores_theme_date ON stock_scores(theme, date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_label_strength_theme_date ON label_strength(theme, date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_execution_signals_theme_date ON execution_signals(theme, date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_execution_signals_action ON execution_signals(action)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_signals_type_date ON signals(signal_type, date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_signals_code ON signals(code)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_theme_strength_date ON theme_strength(date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_news_signals_theme_date ON news_signals(theme, date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_news_signals_sentiment ON news_signals(sentiment)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_human_insights_theme_date ON human_insights(theme, date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_human_insights_view ON human_insights(view)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_human_insights_active ON human_insights(is_active)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_analyst_insights_theme_date ON analyst_insights(theme, date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_analyst_insights_view ON analyst_insights(theme_view)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_analyst_insights_analyst ON analyst_insights(analyst)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_alert_events_theme_date ON alert_events(theme, date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_alert_events_type ON alert_events(alert_type)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_alert_events_status ON alert_events(status)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_assistant_messages_theme_date ON assistant_messages(theme, date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_assistant_messages_session ON assistant_messages(session)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_assistant_messages_priority ON assistant_messages(priority)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_assistant_messages_status ON assistant_messages(status)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_backtest_runs_theme_date ON backtest_runs(theme, start_date, end_date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_backtest_outcomes_run_id ON backtest_outcomes(run_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_backtest_outcomes_code_date ON backtest_outcomes(code, signal_date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_post_market_runs_theme_date ON post_market_runs(theme, date)")
    cursor.execute("PRAGMA table_info(assistant_messages)")
    assistant_columns = [row[1] for row in cursor.fetchall()]
    if "pushed_at" not in assistant_columns:
        cursor.execute("ALTER TABLE assistant_messages ADD COLUMN pushed_at TEXT")
        print("[DB Migration] add assistant_messages.pushed_at")
    if "pushed_channel" not in assistant_columns:
        cursor.execute("ALTER TABLE assistant_messages ADD COLUMN pushed_channel TEXT")
        print("[DB Migration] add assistant_messages.pushed_channel")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_assistant_messages_pushed_at ON assistant_messages(pushed_at)")

    # 迁移逻辑：检查 label_strength 表是否有 confidence 字段，没有则添加
    cursor.execute("PRAGMA table_info(label_strength)")
    columns = [row[1] for row in cursor.fetchall()]
    if "confidence" not in columns:
        cursor.execute("ALTER TABLE label_strength ADD COLUMN confidence TEXT DEFAULT 'normal'")
        print("[DB Migration] 添加 label_strength.confidence 字段")

    # Setup追踪表
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS setup_records (
            setup_id TEXT PRIMARY KEY,
            push_time TEXT NOT NULL,
            push_date TEXT NOT NULL,
            code TEXT NOT NULL,
            name TEXT NOT NULL,
            sector TEXT NOT NULL,
            setup_type TEXT NOT NULL,
            priority INTEGER NOT NULL,
            push_price REAL NOT NULL,
            entry_price_low REAL,
            entry_price_high REAL,
            stop_loss_price REAL,
            trigger_reason TEXT,
            market_strength TEXT,
            emotion_level TEXT,
            close_price REAL,
            max_price REAL,
            min_price REAL,
            mfe REAL,
            mae REAL,
            close_return REAL,
            is_stop_loss BOOLEAN,
            is_target_hit BOOLEAN,
            result_status TEXT,
            failure_reason TEXT,
            updated_time TEXT
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS setup_daily_stats (
            date TEXT NOT NULL,
            setup_type TEXT NOT NULL,
            total_count INTEGER NOT NULL,
            win_count INTEGER NOT NULL,
            loss_count INTEGER NOT NULL,
            flat_count INTEGER NOT NULL,
            avg_return REAL,
            max_return REAL,
            min_return REAL,
            total_return REAL,
            win_rate REAL,
            avg_win REAL,
            avg_loss REAL,
            profit_loss_ratio REAL,
            avg_mfe REAL,
            avg_mae REAL,
            stop_loss_rate REAL,
            PRIMARY KEY (date, setup_type)
        )
    """)

    conn.commit()
    conn.close()


def save_daily_data(df: pd.DataFrame):
    conn = get_connection()
    df.to_sql("stock_daily", conn, if_exists="append", index=False)
    conn.close()


def upsert_daily_data(df: pd.DataFrame):
    conn = get_connection()
    cursor = conn.cursor()

    for _, row in df.iterrows():
        cursor.execute("""
            INSERT OR REPLACE INTO stock_daily
            (code, name, date, open, close, high, low, volume, amount, change_pct, turnover, market_cap)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            row.get("code"), row.get("name"), row.get("date"),
            row.get("open"), row.get("close"), row.get("high"), row.get("low"),
            row.get("volume"), row.get("amount"), row.get("change_pct"),
            row.get("turnover"), row.get("market_cap")
        ))

    conn.commit()
    conn.close()


def save_theme_index(df: pd.DataFrame):
    conn = get_connection()
    cursor = conn.cursor()

    for _, row in df.iterrows():
        cursor.execute("""
            INSERT OR REPLACE INTO theme_index (theme, date, index_value, change_pct)
            VALUES (?, ?, ?, ?)
        """, (row["theme"], row["date"], row["index_value"], row["change_pct"]))

    conn.commit()
    conn.close()


def query_stock_daily(code: str, start_date: str = None, end_date: str = None) -> pd.DataFrame:
    conn = get_connection()
    query = "SELECT * FROM stock_daily WHERE code = ?"
    params = [code]

    if start_date:
        query += " AND date >= ?"
        params.append(start_date)
    if end_date:
        query += " AND date <= ?"
        params.append(end_date)

    query += " ORDER BY date"
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df


def query_theme_stocks_daily(codes: list, start_date: str = None, end_date: str = None) -> pd.DataFrame:
    conn = get_connection()
    placeholders = ",".join(["?"] * len(codes))
    query = f"SELECT * FROM stock_daily WHERE code IN ({placeholders})"
    params = list(codes)

    if start_date:
        query += " AND date >= ?"
        params.append(start_date)
    if end_date:
        query += " AND date <= ?"
        params.append(end_date)

    query += " ORDER BY date, code"
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df


def query_theme_index(theme: str, start_date: str = None, end_date: str = None) -> pd.DataFrame:
    conn = get_connection()
    query = "SELECT * FROM theme_index WHERE theme = ?"
    params = [theme]

    if start_date:
        query += " AND date >= ?"
        params.append(start_date)
    if end_date:
        query += " AND date <= ?"
        params.append(end_date)

    query += " ORDER BY date"
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df


def get_latest_date(code: str = None) -> str:
    conn = get_connection()
    if code:
        cursor = conn.execute(
            "SELECT MAX(date) FROM stock_daily WHERE code = ?", (code,)
        )
    else:
        cursor = conn.execute("SELECT MAX(date) FROM stock_daily")
    result = cursor.fetchone()[0]
    conn.close()
    return result


def save_stock_scores(theme: str, date: str, df: pd.DataFrame):
    """保存评分快照到 stock_scores 表"""
    conn = get_connection()
    cursor = conn.cursor()

    for _, row in df.iterrows():
        cursor.execute("""
            INSERT OR REPLACE INTO stock_scores
            (code, theme, date, name, correlation_score, tech_score,
             overlap_score, value_score, final_score, rating)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            row.get("code"), theme, date, row.get("name"),
            row.get("correlation_score"), row.get("tech_score"),
            row.get("overlap_score"), row.get("value_score"),
            row.get("final_score"), row.get("rating"),
        ))

    conn.commit()
    conn.close()


def query_stock_scores(theme: str, date: str = None, start_date: str = None,
                       end_date: str = None, code: str = None) -> pd.DataFrame:
    """查询评分快照。
    - 不传任何日期参数：返回最新一天
    - date：返回指定日期
    - start_date/end_date：返回区间内全部
    - code：仅返回指定股票
    """
    conn = get_connection()

    if start_date or end_date:
        query = "SELECT * FROM stock_scores WHERE theme = ?"
        params = [theme]
        if start_date:
            query += " AND date >= ?"
            params.append(start_date)
        if end_date:
            query += " AND date <= ?"
            params.append(end_date)
        if code:
            query += " AND code = ?"
            params.append(code)
        query += " ORDER BY date, final_score DESC"
        df = pd.read_sql_query(query, conn, params=params)
        conn.close()
        return df

    if date is None:
        cursor = conn.execute(
            "SELECT MAX(date) FROM stock_scores WHERE theme = ?", (theme,)
        )
        date = cursor.fetchone()[0]
        if not date:
            conn.close()
            return pd.DataFrame()

    query = "SELECT * FROM stock_scores WHERE theme = ? AND date = ?"
    params = [theme, date]
    if code:
        query += " AND code = ?"
        params.append(code)
    query += " ORDER BY final_score DESC"

    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df


def save_signal(signal_type: str, date: str, content: str, level: str = "info",
                theme: str = None, code: str = None, name: str = None,
                extra: str = None) -> int:
    """保存信号，返回 signal_id（重复则返回现有 id）。

    SQLite 中 NULL 不参与 UNIQUE 冲突，因此把 theme/code 的 None 规范化为
    空字符串，确保 market/summary 等无主体的信号也能正确去重。
    """
    theme = theme or ""
    code = code or ""

    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("""
        INSERT OR IGNORE INTO signals
        (signal_type, theme, code, name, date, content, level, extra)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (signal_type, theme, code, name, date, content, level, extra))

    signal_id = cursor.lastrowid
    if signal_id == 0:
        cursor.execute("""
            SELECT id FROM signals WHERE signal_type = ?
            AND theme = ? AND code = ? AND date = ?
        """, (signal_type, theme, code, date))
        row = cursor.fetchone()
        signal_id = row[0] if row else None

    conn.commit()
    conn.close()
    return signal_id


def query_signals(signal_type: str = None, days: int = 7,
                  theme: str = None, code: str = None) -> pd.DataFrame:
    """查询信号"""
    conn = get_connection()
    query = "SELECT * FROM signals WHERE date >= date('now', ?)"
    params = [f"-{days} days"]

    if signal_type:
        query += " AND signal_type = ?"
        params.append(signal_type)
    if theme:
        query += " AND theme = ?"
        params.append(theme)
    if code:
        query += " AND code = ?"
        params.append(code)

    query += " ORDER BY date DESC, created_at DESC"
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df


def save_market_status(date: str, status: str, changes: dict, detail: str = ""):
    """保存市场状态"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT OR REPLACE INTO market_status
        (date, status, sh_change, hs300_change, zz500_change,
         zz1000_change, cyb_change, detail)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        date, status,
        changes.get("sh"), changes.get("hs300"), changes.get("zz500"),
        changes.get("zz1000"), changes.get("cyb"), detail,
    ))
    conn.commit()
    conn.close()


def query_market_status(date: str = None, days: int = 30) -> pd.DataFrame:
    """查询市场状态。date=None 返回最近 days 天"""
    conn = get_connection()
    if date:
        df = pd.read_sql_query(
            "SELECT * FROM market_status WHERE date = ?",
            conn, params=[date]
        )
    else:
        df = pd.read_sql_query(
            f"SELECT * FROM market_status ORDER BY date DESC LIMIT {int(days)}",
            conn
        )
    conn.close()
    return df


def get_latest_market_status() -> dict:
    """获取最新市场状态，无数据返回 None"""
    conn = get_connection()
    cursor = conn.execute("""
        SELECT date, status, sh_change, hs300_change, zz500_change,
               zz1000_change, cyb_change, detail
        FROM market_status ORDER BY date DESC LIMIT 1
    """)
    row = cursor.fetchone()
    conn.close()
    if not row:
        return None
    return {
        "date": row[0], "status": row[1],
        "sh_change": row[2], "hs300_change": row[3],
        "zz500_change": row[4], "zz1000_change": row[5],
        "cyb_change": row[6], "detail": row[7],
    }


def save_notification(channel: str, signal_id: int, status: str = "sent",
                      response: str = None):
    """记录通知发送"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO notifications (channel, signal_id, status, sent_at, response)
        VALUES (?, ?, ?, datetime('now'), ?)
    """, (channel, signal_id, status, response))
    conn.commit()
    conn.close()


def save_theme_strength(date: str, df: pd.DataFrame):
    """保存主题强度排名"""
    conn = get_connection()
    cursor = conn.cursor()
    for _, row in df.iterrows():
        cursor.execute("""
            INSERT OR REPLACE INTO theme_strength
            (theme, date, momentum_score, breadth_score, volume_score,
             strength_score, rank)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            row.get("theme"), date,
            row.get("momentum_score"), row.get("breadth_score"),
            row.get("volume_score"), row.get("strength_score"),
            row.get("rank"),
        ))
    conn.commit()
    conn.close()


def query_theme_strength(date: str = None, theme: str = None) -> pd.DataFrame:
    """查询主题强度。date=None 返回最新一天"""
    conn = get_connection()
    if date is None:
        cursor = conn.execute("SELECT MAX(date) FROM theme_strength")
        row = cursor.fetchone()
        date = row[0] if row else None
        if not date:
            conn.close()
            return pd.DataFrame()

    query = "SELECT * FROM theme_strength WHERE date = ?"
    params = [date]
    if theme:
        query += " AND theme = ?"
        params.append(theme)
    query += " ORDER BY rank ASC"

    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df


# ===== Positions（持仓）=====

def add_position(code: str, name: str, theme: str, entry_date: str,
                 entry_price: float, shares: float = 0, note: str = "") -> None:
    """新增/更新持仓"""
    conn = get_connection()
    conn.execute("""
        INSERT OR REPLACE INTO positions
        (code, name, theme, entry_date, entry_price, shares, note)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (code, name, theme, entry_date, entry_price, shares, note))
    conn.commit()
    conn.close()


def remove_position(code: str) -> None:
    """移除持仓"""
    conn = get_connection()
    conn.execute("DELETE FROM positions WHERE code = ?", (code,))
    conn.commit()
    conn.close()


def query_positions(theme: str = None) -> pd.DataFrame:
    """查询持仓列表"""
    conn = get_connection()
    if theme:
        df = pd.read_sql_query(
            "SELECT * FROM positions WHERE theme = ?", conn, params=[theme])
    else:
        df = pd.read_sql_query("SELECT * FROM positions", conn)
    conn.close()
    return df


def is_held(code: str) -> bool:
    """判断某股是否在持仓中"""
    conn = get_connection()
    cursor = conn.execute("SELECT 1 FROM positions WHERE code = ? LIMIT 1", (code,))
    held = cursor.fetchone() is not None
    conn.close()
    return held


# ===== Label Strength（概念/标签强度）=====

def save_label_strength(theme: str, date: str, df: pd.DataFrame):
    """保存 label 强度排名"""
    conn = get_connection()
    cursor = conn.cursor()
    for _, row in df.iterrows():
        cursor.execute("""
            INSERT OR REPLACE INTO label_strength
            (date, theme, label, strength_score, avg_change_pct, up_ratio,
             amount, stock_count, leader_codes, leader_names, confidence)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            date, theme, row.get("label"),
            row.get("strength_score"), row.get("avg_change_pct"),
            row.get("up_ratio"), row.get("amount"),
            row.get("stock_count"), row.get("leader_codes"),
            row.get("leader_names"), row.get("confidence", "normal"),
        ))
    conn.commit()
    conn.close()


def query_label_strength(theme: str, date: str = None, limit: int = 20) -> pd.DataFrame:
    """查询 label 强度。date=None 返回最新一天"""
    conn = get_connection()
    if date is None:
        cursor = conn.execute(
            "SELECT MAX(date) FROM label_strength WHERE theme = ?", (theme,)
        )
        row = cursor.fetchone()
        date = row[0] if row else None
        if not date:
            conn.close()
            return pd.DataFrame()

    # 修复：参数化 limit，避免 SQL 注入
    limit = int(limit) if limit else None
    query = "SELECT * FROM label_strength WHERE theme = ? AND date = ? ORDER BY strength_score DESC"
    params = [theme, date]

    if limit:
        query += " LIMIT ?"
        params.append(limit)

    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df


def save_execution_signals(theme: str, date: str, df: pd.DataFrame):
    """保存执行信号"""
    conn = get_connection()
    cursor = conn.cursor()
    for _, row in df.iterrows():
        cursor.execute("""
            INSERT OR REPLACE INTO execution_signals
            (date, theme, code, name, action, execution_score, trend_score, volume_score,
             position_score, risk_score, close, ma5, ma10, ma20, ma60, amount_ratio,
             ma20_deviation, gain_5d, gain_20d, reason, confidence)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            date, theme, row.get("code"), row.get("name"), row.get("action"),
            row.get("execution_score"), row.get("trend_score"), row.get("volume_score"),
            row.get("position_score"), row.get("risk_score"), row.get("close"),
            row.get("ma5"), row.get("ma10"), row.get("ma20"), row.get("ma60"),
            row.get("amount_ratio"), row.get("ma20_deviation"),
            row.get("gain_5d"), row.get("gain_20d"),
            row.get("reason"), row.get("confidence", "normal"),
        ))
    conn.commit()
    conn.close()


def query_execution_signals(theme: str, date: str = None, action: str = None, limit: int = 50) -> pd.DataFrame:
    """查询执行信号。date=None 返回最新一天"""
    conn = get_connection()
    if date is None:
        cursor = conn.execute(
            "SELECT MAX(date) FROM execution_signals WHERE theme = ?", (theme,)
        )
        row = cursor.fetchone()
        date = row[0] if row else None
        if not date:
            conn.close()
            return pd.DataFrame()

    query = "SELECT * FROM execution_signals WHERE theme = ? AND date = ?"
    params = [theme, date]

    if action:
        query += " AND action = ?"
        params.append(action)

    query += " ORDER BY execution_score DESC"

    limit = int(limit) if limit else None
    if limit:
        query += " LIMIT ?"
        params.append(limit)

    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df

# ===== News Signals =====

def save_news_signals(theme: str, date: str, rows) -> None:
    """Persist structured news signals. rows can be list[dict] or DataFrame."""
    if hasattr(rows, "to_dict"):
        items = rows.to_dict(orient="records")
    else:
        items = list(rows or [])

    conn = get_connection()
    cursor = conn.cursor()
    for row in items:
        cursor.execute("""
            INSERT OR REPLACE INTO news_signals
            (date, theme, title, source, url, published_at, sentiment, impact_score,
             related_labels, related_stocks, reacted_status, validity_days, summary,
             implication, confidence)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            row.get("date") or date, row.get("theme") or theme, row.get("title"),
            row.get("source", ""), row.get("url", ""), row.get("published_at", ""),
            row.get("sentiment", "neutral"), row.get("impact_score", 0),
            row.get("related_labels", ""), row.get("related_stocks", ""),
            row.get("reacted_status", "unknown"), row.get("validity_days", 1),
            row.get("summary", ""), row.get("implication", ""),
            row.get("confidence", "normal"),
        ))
    conn.commit()
    conn.close()


def query_news_signals(theme: str = None, date: str = None, limit: int = 20) -> pd.DataFrame:
    """Query structured news signals. date=None returns latest date for the theme."""
    conn = get_connection()
    params = []
    if date is None:
        if theme:
            cursor = conn.execute("SELECT MAX(date) FROM news_signals WHERE theme = ?", (theme,))
        else:
            cursor = conn.execute("SELECT MAX(date) FROM news_signals")
        row = cursor.fetchone()
        date = row[0] if row and row[0] else None
        if not date:
            conn.close()
            return pd.DataFrame()

    query = "SELECT * FROM news_signals WHERE date = ?"
    params.append(date)
    if theme:
        query += " AND (theme = ? OR theme IS NULL OR theme = '')"
        params.append(theme)
    query += " ORDER BY impact_score DESC, created_at DESC"
    limit = int(limit) if limit else None
    if limit:
        query += " LIMIT ?"
        params.append(limit)
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df

# ===== Human Insights =====

def save_human_insights(theme: str, date: str, rows) -> None:
    """Persist structured human insights. rows can be list[dict] or DataFrame."""
    if hasattr(rows, "to_dict"):
        items = rows.to_dict(orient="records")
    else:
        items = list(rows or [])

    conn = get_connection()
    cursor = conn.cursor()
    for row in items:
        cursor.execute("""
            INSERT OR REPLACE INTO human_insights
            (date, theme, author, title, content, source_type, view, conviction,
             impact_score, related_labels, related_stocks, validity_days,
             confidence, is_active)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            row.get("date") or date, row.get("theme") or theme,
            row.get("author", ""), row.get("title"), row.get("content", ""),
            row.get("source_type", "manual"), row.get("view", "neutral"),
            row.get("conviction", 3), row.get("impact_score", 0),
            row.get("related_labels", ""), row.get("related_stocks", ""),
            row.get("validity_days", 3), row.get("confidence", "normal"),
            1 if row.get("is_active", True) else 0,
        ))
    conn.commit()
    conn.close()


def query_human_insights(theme: str = None, date: str = None, active_only: bool = True, limit: int = 20) -> pd.DataFrame:
    """Query structured human insights. date=None returns latest date for the theme."""
    conn = get_connection()
    params = []
    if date is None:
        if theme:
            cursor = conn.execute("SELECT MAX(date) FROM human_insights WHERE theme = ?", (theme,))
        else:
            cursor = conn.execute("SELECT MAX(date) FROM human_insights")
        row = cursor.fetchone()
        date = row[0] if row and row[0] else None
        if not date:
            conn.close()
            return pd.DataFrame()

    query = "SELECT * FROM human_insights WHERE date = ?"
    params.append(date)
    if theme:
        query += " AND (theme = ? OR theme IS NULL OR theme = '')"
        params.append(theme)
    if active_only:
        query += " AND is_active = 1"
    query += " ORDER BY impact_score DESC, conviction DESC, created_at DESC"
    limit = int(limit) if limit else None
    if limit:
        query += " LIMIT ?"
        params.append(limit)
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df


# ===== Analyst Insights =====

def save_analyst_insights(theme: str, date: str, rows) -> None:
    """Persist analyst insight archive rows. rows can be list[dict] or DataFrame."""
    if hasattr(rows, "to_dict"):
        items = rows.to_dict(orient="records")
    else:
        items = list(rows or [])

    conn = get_connection()
    cursor = conn.cursor()
    for row in items:
        metadata = row.get("metadata", {})
        if isinstance(metadata, str):
            metadata_text = metadata
        else:
            metadata_text = json.dumps(metadata or {}, ensure_ascii=False)
        cursor.execute("""
            INSERT OR REPLACE INTO analyst_insights
            (date, theme, analyst, title, content, theme_view, theme_judgment,
             risk_tip, source_type, source_ref, conviction, impact_score,
             related_labels, related_stocks, metadata)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            row.get("date") or date,
            row.get("theme") or theme,
            row.get("analyst") or row.get("author") or "manual",
            row.get("title"),
            row.get("content", ""),
            row.get("theme_view") or row.get("view") or "neutral",
            row.get("theme_judgment", ""),
            row.get("risk_tip", ""),
            row.get("source_type", "manual"),
            row.get("source_ref", ""),
            row.get("conviction", 3),
            row.get("impact_score", 0),
            row.get("related_labels", ""),
            row.get("related_stocks", ""),
            metadata_text,
        ))
    conn.commit()
    conn.close()


def query_analyst_insights(theme: str = None, date: str = None,
                           analyst: str = None, limit: int = 20) -> pd.DataFrame:
    """Query analyst insight archive rows. date=None returns latest matching date."""
    conn = get_connection()
    params = []
    if date is None:
        query_date = "SELECT MAX(date) FROM analyst_insights"
        date_params = []
        where = []
        if theme:
            where.append("(theme = ? OR theme IS NULL OR theme = '')")
            date_params.append(theme)
        if analyst:
            where.append("analyst = ?")
            date_params.append(analyst)
        if where:
            query_date += " WHERE " + " AND ".join(where)
        row = conn.execute(query_date, date_params).fetchone()
        date = row[0] if row and row[0] else None
        if not date:
            conn.close()
            return pd.DataFrame()

    query = "SELECT * FROM analyst_insights WHERE date = ?"
    params.append(date)
    if theme:
        query += " AND (theme = ? OR theme IS NULL OR theme = '')"
        params.append(theme)
    if analyst:
        query += " AND analyst = ?"
        params.append(analyst)
    query += " ORDER BY impact_score DESC, conviction DESC, created_at DESC"
    limit = int(limit) if limit else None
    if limit:
        query += " LIMIT ?"
        params.append(limit)
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df

# ===== Alert Events =====

def save_alert_events(theme: str, date: str, rows) -> int:
    """Persist deduplicated alert events. Returns number of newly inserted rows."""
    if hasattr(rows, "to_dict"):
        items = rows.to_dict(orient="records")
    else:
        items = list(rows or [])

    conn = get_connection()
    cursor = conn.cursor()
    inserted = 0
    for row in items:
        payload = row.get("payload", {})
        if isinstance(payload, str):
            payload_text = payload
        else:
            payload_text = json.dumps(payload or {}, ensure_ascii=False)
        before = conn.total_changes
        cursor.execute("""
            INSERT OR IGNORE INTO alert_events
            (date, theme, alert_type, severity, code, name, title, content,
             reason, source, dedupe_key, payload, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            row.get("date") or date,
            row.get("theme") or theme,
            row.get("alert_type"),
            row.get("severity", "info"),
            row.get("code"),
            row.get("name"),
            row.get("title"),
            row.get("content", ""),
            row.get("reason", ""),
            row.get("source", "system"),
            row.get("dedupe_key"),
            payload_text,
            row.get("status", "new"),
        ))
        if conn.total_changes > before:
            inserted += 1
    conn.commit()
    conn.close()
    return inserted


def query_alert_events(theme: str = None, date: str = None, alert_type: str = None,
                       status: str = None, limit: int = 50) -> pd.DataFrame:
    """Query alert events. date=None returns latest date for the selected theme."""
    conn = get_connection()
    params = []
    if date is None:
        if theme:
            cursor = conn.execute("SELECT MAX(date) FROM alert_events WHERE theme = ?", (theme,))
        else:
            cursor = conn.execute("SELECT MAX(date) FROM alert_events")
        row = cursor.fetchone()
        date = row[0] if row and row[0] else None
        if not date:
            conn.close()
            return pd.DataFrame()

    query = "SELECT * FROM alert_events WHERE date = ?"
    params.append(date)
    if theme:
        query += " AND theme = ?"
        params.append(theme)
    if alert_type:
        query += " AND alert_type = ?"
        params.append(alert_type)
    if status:
        query += " AND status = ?"
        params.append(status)
    query += " ORDER BY created_at DESC, id DESC"
    limit = int(limit) if limit else None
    if limit:
        query += " LIMIT ?"
        params.append(limit)
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df

# ===== Assistant Messages =====

def save_assistant_messages(theme: str, date: str, rows) -> int:
    """Persist deduplicated assistant messages. Returns newly inserted rows."""
    if hasattr(rows, "to_dict"):
        items = rows.to_dict(orient="records")
    else:
        items = list(rows or [])

    conn = get_connection()
    cursor = conn.cursor()
    inserted = 0
    for row in items:
        payload = row.get("payload", {})
        if isinstance(payload, str):
            payload_text = payload
        else:
            payload_text = json.dumps(payload or {}, ensure_ascii=False)
        before = conn.total_changes
        cursor.execute("""
            INSERT OR IGNORE INTO assistant_messages
            (date, theme, session, priority, title, body, action, reason,
             code, name, source, dedupe_key, payload, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            row.get("date") or date,
            row.get("theme") or theme,
            row.get("session"),
            row.get("priority", "info"),
            row.get("title"),
            row.get("body", ""),
            row.get("action", ""),
            row.get("reason", ""),
            row.get("code"),
            row.get("name"),
            row.get("source", "system"),
            row.get("dedupe_key"),
            payload_text,
            row.get("status", "new"),
        ))
        if conn.total_changes > before:
            inserted += 1
    conn.commit()
    conn.close()
    return inserted


def query_assistant_messages(theme: str = None, date: str = None, session: str = None,
                             status: str = None, limit: int = 50) -> pd.DataFrame:
    """Query assistant messages. date=None returns latest date for the selected theme."""
    conn = get_connection()
    params = []
    if date is None:
        if theme:
            cursor = conn.execute("SELECT MAX(date) FROM assistant_messages WHERE theme = ?", (theme,))
        else:
            cursor = conn.execute("SELECT MAX(date) FROM assistant_messages")
        row = cursor.fetchone()
        date = row[0] if row and row[0] else None
        if not date:
            conn.close()
            return pd.DataFrame()

    query = "SELECT * FROM assistant_messages WHERE date = ?"
    params.append(date)
    if theme:
        query += " AND theme = ?"
        params.append(theme)
    if session:
        query += " AND session = ?"
        params.append(session)
    if status:
        query += " AND status = ?"
        params.append(status)
    query += """
        ORDER BY
          CASE priority WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,
          created_at DESC,
          id DESC
    """
    limit = int(limit) if limit else None
    if limit:
        query += " LIMIT ?"
        params.append(limit)
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df


def mark_assistant_message_read(message_id: int) -> bool:
    """Mark one assistant message as read. Returns True when a row was updated."""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "UPDATE assistant_messages SET status = 'read' WHERE id = ?",
        (int(message_id),),
    )
    updated = cursor.rowcount > 0
    conn.commit()
    conn.close()
    return updated


def query_unpushed_assistant_messages(theme: str = None, date: str = None,
                                      limit: int = 50) -> pd.DataFrame:
    """Query assistant messages that have not been delivered to a push channel."""
    conn = get_connection()
    params = []
    if date is None:
        if theme:
            cursor = conn.execute("SELECT MAX(date) FROM assistant_messages WHERE theme = ?", (theme,))
        else:
            cursor = conn.execute("SELECT MAX(date) FROM assistant_messages")
        row = cursor.fetchone()
        date = row[0] if row and row[0] else None
        if not date:
            conn.close()
            return pd.DataFrame()

    query = "SELECT * FROM assistant_messages WHERE date = ? AND pushed_at IS NULL"
    params.append(date)
    if theme:
        query += " AND theme = ?"
        params.append(theme)
    query += """
        ORDER BY
          CASE priority WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,
          created_at ASC,
          id ASC
    """
    limit = int(limit) if limit else None
    if limit:
        query += " LIMIT ?"
        params.append(limit)
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df


def mark_assistant_messages_pushed(message_ids, channel: str = "feishu") -> int:
    """Mark delivered assistant messages. Returns the number of updated rows."""
    ids = [int(message_id) for message_id in (message_ids or [])]
    if not ids:
        return 0
    placeholders = ",".join("?" for _ in ids)
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        f"""
        UPDATE assistant_messages
        SET pushed_at = datetime('now'), pushed_channel = ?
        WHERE id IN ({placeholders}) AND pushed_at IS NULL
        """,
        [channel] + ids,
    )
    updated = cursor.rowcount
    conn.commit()
    conn.close()
    return updated


def get_latest_assistant_push_time(theme: str = None, date: str = None,
                                   channel: str = "feishu") -> str | None:
    """Return the latest pushed_at timestamp for assistant messages."""
    conn = get_connection()
    query = "SELECT MAX(pushed_at) FROM assistant_messages WHERE pushed_at IS NOT NULL"
    params = []
    if theme:
        query += " AND theme = ?"
        params.append(theme)
    if date:
        query += " AND date = ?"
        params.append(date)
    if channel:
        query += " AND pushed_channel = ?"
        params.append(channel)
    row = conn.execute(query, params).fetchone()
    conn.close()
    return row[0] if row and row[0] else None


def summarize_assistant_messages(theme: str = None, date: str = None) -> dict:
    """Return unread and session counts for the latest or selected assistant date."""
    conn = get_connection()
    params = []
    if date is None:
        if theme:
            cursor = conn.execute("SELECT MAX(date) FROM assistant_messages WHERE theme = ?", (theme,))
        else:
            cursor = conn.execute("SELECT MAX(date) FROM assistant_messages")
        row = cursor.fetchone()
        date = row[0] if row and row[0] else None
        if not date:
            conn.close()
            return {
                "latest_date": None,
                "theme": theme,
                "total": 0,
                "unread": 0,
                "critical_unread": 0,
                "by_session": {
                    "pre_market": {"total": 0, "unread": 0, "critical_unread": 0},
                    "intraday": {"total": 0, "unread": 0, "critical_unread": 0},
                    "post_market": {"total": 0, "unread": 0, "critical_unread": 0},
                },
            }

    query = """
        SELECT session, status, priority, COUNT(*) AS count
        FROM assistant_messages
        WHERE date = ?
    """
    params.append(date)
    if theme:
        query += " AND theme = ?"
        params.append(theme)
    query += " GROUP BY session, status, priority"

    by_session = {
        "pre_market": {"total": 0, "unread": 0, "critical_unread": 0},
        "intraday": {"total": 0, "unread": 0, "critical_unread": 0},
        "post_market": {"total": 0, "unread": 0, "critical_unread": 0},
    }
    total = 0
    unread = 0
    critical_unread = 0
    rows = conn.execute(query, params).fetchall()
    for session, status, priority, count in rows:
        session_key = session if session in by_session else "intraday"
        count = int(count or 0)
        is_unread = status != "read"
        is_critical = priority == "critical"
        by_session[session_key]["total"] += count
        total += count
        if is_unread:
            by_session[session_key]["unread"] += count
            unread += count
            if is_critical:
                by_session[session_key]["critical_unread"] += count
                critical_unread += count

    conn.close()
    return {
        "latest_date": date,
        "theme": theme,
        "total": total,
        "unread": unread,
        "critical_unread": critical_unread,
        "by_session": by_session,
    }


# ===== Backtest Results =====

def save_backtest_run(theme: str, start_date: str, end_date: str,
                      horizon_days: int, summary: dict, outcomes) -> int:
    """Persist one backtest run and its per-signal outcomes."""
    if hasattr(outcomes, "to_dict"):
        items = outcomes.to_dict(orient="records")
    else:
        items = list(outcomes or [])

    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO backtest_runs
        (theme, start_date, end_date, horizon_days, total, hit_rate,
         avg_return_pct, median_return_pct, summary_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        theme,
        start_date,
        end_date,
        int(horizon_days),
        int(summary.get("total", 0) or 0),
        summary.get("hit_rate"),
        summary.get("avg_return_pct"),
        summary.get("median_return_pct"),
        json.dumps(summary or {}, ensure_ascii=False),
    ))
    run_id = int(cursor.lastrowid)

    for row in items:
        cursor.execute("""
            INSERT INTO backtest_outcomes
            (run_id, signal_date, exit_date, theme, code, name, action,
             execution_score, final_score, rating, entry_close, exit_close,
             forward_return_pct, is_hit, reason)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            run_id,
            row.get("signal_date"),
            row.get("exit_date"),
            row.get("theme") or theme,
            row.get("code"),
            row.get("name"),
            row.get("action"),
            row.get("execution_score"),
            row.get("final_score"),
            row.get("rating"),
            row.get("entry_close"),
            row.get("exit_close"),
            row.get("forward_return_pct"),
            1 if row.get("is_hit") else 0,
            row.get("reason"),
        ))

    conn.commit()
    conn.close()
    return run_id


def query_backtest_runs(theme: str = None, limit: int = 20) -> pd.DataFrame:
    """Query recent persisted backtest runs."""
    conn = get_connection()
    query = "SELECT * FROM backtest_runs"
    params = []
    if theme:
        query += " WHERE theme = ?"
        params.append(theme)
    query += " ORDER BY created_at DESC, id DESC"
    limit = int(limit) if limit else None
    if limit:
        query += " LIMIT ?"
        params.append(limit)
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df


def query_backtest_outcomes(run_id: int) -> pd.DataFrame:
    """Query all outcomes for one backtest run."""
    conn = get_connection()
    df = pd.read_sql_query(
        """
        SELECT * FROM backtest_outcomes
        WHERE run_id = ?
        ORDER BY signal_date, action, code
        """,
        conn,
        params=[int(run_id)],
    )
    conn.close()
    return df


# ===== Post-Market Close Loop Runs =====

def save_post_market_run(date: str, theme: str, pushed: bool = False,
                         push_result: dict | None = None,
                         backtest_run_id: int | None = None,
                         digest_preview: str = "") -> int:
    """Persist one post-market close-loop run."""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO post_market_runs
        (date, theme, pushed, push_result, backtest_run_id, digest_preview)
        VALUES (?, ?, ?, ?, ?, ?)
    """, (
        date,
        theme,
        1 if pushed else 0,
        json.dumps(push_result or {}, ensure_ascii=False),
        backtest_run_id,
        (digest_preview or "")[:1000],
    ))
    run_id = int(cursor.lastrowid)
    conn.commit()
    conn.close()
    return run_id


def query_post_market_runs(theme: str = None, date: str = None, limit: int = 20) -> pd.DataFrame:
    """Query persisted post-market close-loop runs."""
    conn = get_connection()
    query = "SELECT * FROM post_market_runs"
    params = []
    where = []
    if theme:
        where.append("theme = ?")
        params.append(theme)
    if date:
        where.append("date = ?")
        params.append(date)
    if where:
        query += " WHERE " + " AND ".join(where)
    query += " ORDER BY created_at DESC, id DESC"
    limit = int(limit) if limit else None
    if limit:
        query += " LIMIT ?"
        params.append(limit)
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df
