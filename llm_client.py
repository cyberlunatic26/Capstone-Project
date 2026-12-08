import os
from dotenv import load_dotenv
from pydantic import ValidationError
from mock_llm import mock_parse_trip_request
from schemas import TripQuery

load_dotenv()


def extract_trip_query(text: str) -> TripQuery:
    mode = os.getenv("LLM_MODE", "mock").strip().lower()
    if mode == "gemini":
        from google import genai
        from google.genai import types

        api_key = os.getenv("GEMINI_API_KEY", "")
        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=text,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=TripQuery,
                system_instruction=(
                    "Extract intercity bus search parameters (origin, destination, "
                    "max_fare_inr, bus_type) into JSON."
                ),
            ),
        )
        raw = response.text or ""
    else:
        raw = mock_parse_trip_request(text)

    if not raw or not raw.strip():
        raise ValueError("Empty reply from language model")

    try:
        query = TripQuery.model_validate_json(raw)
    except ValidationError as exc:
        raise ValueError("Invalid JSON reply from language model") from exc

    if (
        query.origin is None
        and query.destination is None
        and query.max_fare_inr is None
        and query.bus_type is None
    ):
        raise ValueError("No trip filters extracted from query")

    return query
