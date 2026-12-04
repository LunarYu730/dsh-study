import sys, json
try:
    import fitz
except Exception as e:
    print(json.dumps({'ok': False, 'error': 'pymupdf-missing: ' + str(e)}))
    sys.exit(0)
path = sys.argv[1]
try:
    doc = fitz.open(path)
    pages = []
    for i, page in enumerate(doc):
        text = page.get_text('text') or ''
        pages.append({'page': i + 1, 'text': text})
    print(json.dumps({'ok': True, 'pages': pages, 'n': len(pages)}))
except Exception as e:
    print(json.dumps({'ok': False, 'error': str(e)}))