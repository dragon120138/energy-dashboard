"""Configuration loader - reads user's API key from apikey.txt or env var."""
import os


def get_credential():
    # 1) Environment variable
    key = os.environ.get('DEEPSEEK_API_KEY', '').strip()
    if len(key) > 20:
        return key

    # 2) apikey.txt in the same directory
    keyfile = os.path.join(os.path.dirname(__file__), 'apikey.txt')
    if os.path.exists(keyfile):
        with open(keyfile, 'r') as f:
            key = f.read().strip()
            if len(key) > 20:
                return key

    return ''  # empty = AI chat disabled
