from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
import sqlite3
from uuid import UUID, uuid4
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal

router=APIRouter(prefix="/generated-reports",tags=["generated reports"])
DB=Path(__file__).resolve().parents[4]/".local-data"/"generated_reports.sqlite3"

class ReportWrite(BaseModel):
    inspection_id: UUID | None = None
    registration: str = Field(default="",max_length=32)
    text: str = Field(min_length=1,max_length=30000)
    source: str = Field(default="Local report draft",max_length=80)
    report_id: UUID | None = None

def connect():
    DB.parent.mkdir(parents=True,exist_ok=True)
    db=sqlite3.connect(DB,timeout=15)
    db.row_factory=sqlite3.Row
    db.execute("""CREATE TABLE IF NOT EXISTS generated_reports (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, inspection_id TEXT,
        registration TEXT NOT NULL, text TEXT NOT NULL, source TEXT NOT NULL,
        updated_at TEXT NOT NULL)""")
    return db

@router.get("")
def list_reports(principal:AuthenticatedPrincipal=Depends(get_current_principal)):
    with closing(connect()) as db:
        rows=db.execute("""SELECT id,inspection_id,registration,text,source,updated_at
            FROM generated_reports WHERE owner=? ORDER BY updated_at DESC""",
            (str(principal.user_id),)).fetchall()
        return [dict(row) for row in rows]

@router.post("")
async def save_report(body:ReportWrite, principal:AuthenticatedPrincipal=Depends(get_current_principal)):
    if body.inspection_id:
        from app.infrastructure.supabase_api import supabase_request, SupabaseRequestError, raise_supabase_http_error
        try:
            rows=await supabase_request("GET","/rest/v1/inspections",principal.access_token,
                params={"select":"id","id":f"eq.{body.inspection_id}","limit":"1"})
        except SupabaseRequestError as error:
            raise_supabase_http_error(error,"Inspection read")
        if not rows:
            raise HTTPException(404,"Inspection not found.")
    key=str(body.report_id or uuid4())
    now=datetime.now(timezone.utc).isoformat()
    with closing(connect()) as db, db:
        if body.report_id:
            result=db.execute("""UPDATE generated_reports SET inspection_id=?,registration=?,text=?,source=?,updated_at=?
                WHERE id=? AND owner=?""",(str(body.inspection_id) if body.inspection_id else None,
                body.registration,body.text,body.source,now,key,str(principal.user_id)))
            if not result.rowcount:
                raise HTTPException(404,"Report not found.")
        else:
            db.execute("INSERT INTO generated_reports VALUES (?,?,?,?,?,?,?)",
                (key,str(principal.user_id),str(body.inspection_id) if body.inspection_id else None,
                 body.registration,body.text,body.source,now))
    return {"id":key,"updated_at":now}
