#!/usr/bin/env python
"""Test ANPR packages import and basic functionality."""
import sys
import os

# Add the ai-service venv site-packages to path
sys.path.insert(0, r'E:\District_hack\services\ai-service\.venv\Lib\site-packages')

print("Testing OpenCV import...")
try:
    import cv2
    print(f"  OpenCV {cv2.__version__} - OK")
except ImportError as e:
    print(f"  OpenCV import failed: {e}")
    sys.exit(1)

print("Testing EasyOCR import...")
try:
    import easyocr
    print(f"  EasyOCR {easyocr.__version__} - OK")
except ImportError as e:
    print(f"  EasyOCR import failed: {e}")
    sys.exit(1)

print("Testing basic image read...")
try:
    # Create a simple test image with text
    import numpy as np
    img = np.zeros((100, 400, 3), dtype=np.uint8)
    # Test that OpenCV can read/write
    cv2.imwrite('/tmp/test_anpr.jpg', img)
    read_img = cv2.imread('/tmp/test_anpr.jpg')
    print(f"  OpenCV read/write - OK (shape: {read_img.shape})")
except Exception as e:
    print(f"  Image test failed: {e}")
    sys.exit(1)

print("All ANPR packages ready!")