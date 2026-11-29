"""Print the OpenAPI contract of the same app served by uvicorn."""
import json

from main import app

if __name__ == "__main__":
    print(json.dumps(app.openapi(), indent=2))
