"""Test configuration: a fixed test key, set before the application is imported."""

import os

TEST_API_KEY = "test-key-0123456789-abcdefghijklmnopqrstuvwxyz"

os.environ["AI_ENGINE_ENV"] = "test"
os.environ["AI_ENGINE_API_KEY"] = TEST_API_KEY
