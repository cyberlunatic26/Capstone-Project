import math


def merge_sorted(a, b, key=lambda x: x):
    """Merges two lists that are each already sorted by key into one new sorted list.
    When two keys are equal, the element from a comes first. Two pointers, one pass, O(n + m)."""
    result = []
    i, j = 0, 0
    len_a, len_b = len(a), len(b)
    while i < len_a and j < len_b:
        if key(a[i]) <= key(b[j]):
            result.append(a[i])
            i += 1
        else:
            result.append(b[j])
            j += 1
    while i < len_a:
        result.append(a[i])
        i += 1
    while j < len_b:
        result.append(b[j])
        j += 1
    return result


def second_highest_fare(fares):
    """The second-largest distinct value in fares, or None when there are fewer than two
    distinct values. One pass keeping the largest and the second largest; no sorting. O(n)."""
    first = None
    second = None
    for f in fares:
        if first is None or f > first:
            second = first
            first = f
        elif f != first and (second is None or f > second):
            second = f
    return second


def duplicate_bookings(bookings):
    """bookings is a list of dicts with passenger_id and trip_id.
    Returns the sorted list of (passenger_id, trip_id) pairs that occur more than once.
    One pass with a dictionary of counts."""
    counts = {}
    for b in bookings:
        pair = (b["passenger_id"], b["trip_id"])
        counts[pair] = counts.get(pair, 0) + 1
    return sorted(pair for pair, count in counts.items() if count > 1)


def pairs_for_budget_nested(fares, budget):
    """Returns (pairs, comparisons): every index pair (i, j) with i < j and
    fares[i] + fares[j] == budget, listed in increasing order, and the number of
    pair comparisons made. Two nested loops. Time O(n^2)."""
    pairs = []
    comparisons = 0
    n = len(fares)
    for i in range(n):
        for j in range(i + 1, n):
            comparisons += 1
            if fares[i] + fares[j] == budget:
                pairs.append((i, j))
    return pairs, comparisons


def pairs_for_budget_hashed(fares, budget):
    """Returns (pairs, lookups): the same pairs list as the nested version, and the
    number of dictionary lookups made (one per fare). A single pass over the list
    finds the pairs ordered by their later index j, so sort the pairs by increasing
    (i, j) before returning."""
    seen = {}
    pairs = []
    lookups = 0
    for j, fare in enumerate(fares):
        complement = budget - fare
        lookups += 1
        if complement in seen:
            for i in seen[complement]:
                pairs.append((i, j))
        if fare not in seen:
            seen[fare] = []
        seen[fare].append(j)
    pairs.sort()
    return pairs, lookups


def cosine_similarity(a, b):
    """Hand-written cosine similarity: dot product divided by the product of magnitudes.
    If either magnitude is 0 return 0.0."""
    dot = 0.0
    norm_a = 0.0
    norm_b = 0.0
    for x, y in zip(a, b):
        dot += x * y
        norm_a += x * x
        norm_b += y * y
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (math.sqrt(norm_a) * math.sqrt(norm_b))