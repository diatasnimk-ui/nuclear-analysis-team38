"""Tiny SQLite helper used by the Flask app and the model."""
import sqlite3
import pandas as pd
import config as C


def connect():
    return sqlite3.connect(C.DB_PATH)


def read(table_or_sql: str, params=()) -> pd.DataFrame:
    sql = table_or_sql if " " in table_or_sql.strip() else f"SELECT * FROM {table_or_sql}"
    with connect() as con:
        return pd.read_sql(sql, con, params=params)


def write(df: pd.DataFrame, table: str):
    with connect() as con:
        df.to_sql(table, con, index=False, if_exists="replace")


def tables() -> list:
    with connect() as con:
        return [r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
