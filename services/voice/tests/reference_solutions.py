"""A correct Python solution for every coding problem, used to check the test cases in coding_problems.json."""

SOLUTIONS = {
"co-arrays-hashing-1": '''
def two_sum(nums, target):
    seen = {}
    for i, n in enumerate(nums):
        if target - n in seen:
            return [seen[target - n], i]
        seen[n] = i
''',
"co-arrays-hashing-2": '''
def group_anagrams(words):
    groups = {}
    for w in words:
        groups.setdefault("".join(sorted(w)), []).append(w)
    return list(groups.values())
''',
"co-arrays-hashing-3": '''
def longest_consecutive(nums):
    have, best = set(nums), 0
    for n in have:
        if n - 1 not in have:
            end = n
            while end in have:
                end += 1
            best = max(best, end - n)
    return best
''',
"co-arrays-hashing-4": '''
def top_k_frequent(nums, k):
    return [n for n, _ in collections.Counter(nums).most_common(k)]
''',
"co-arrays-hashing-5": '''
def product_except_self(nums):
    out, left, right = [1] * len(nums), 1, 1
    for i, n in enumerate(nums):
        out[i] *= left
        left *= n
    for i in range(len(nums) - 1, -1, -1):
        out[i] *= right
        right *= nums[i]
    return out
''',
"co-two-pointers-1": '''
def is_palindrome(s):
    t = [c.lower() for c in s if c.isalnum()]
    return t == t[::-1]
''',
"co-two-pointers-2": '''
def max_area(heights):
    i, j, best = 0, len(heights) - 1, 0
    while i < j:
        best = max(best, (j - i) * min(heights[i], heights[j]))
        if heights[i] < heights[j]:
            i += 1
        else:
            j -= 1
    return best
''',
"co-two-pointers-3": '''
def three_sum(nums):
    nums, out = sorted(nums), []
    for i, a in enumerate(nums):
        if i and nums[i - 1] == a:
            continue
        l, r = i + 1, len(nums) - 1
        while l < r:
            s = a + nums[l] + nums[r]
            if s < 0:
                l += 1
            elif s > 0:
                r -= 1
            else:
                out.append([a, nums[l], nums[r]])
                l += 1
                while l < r and nums[l] == nums[l - 1]:
                    l += 1
    return out
''',
"co-sliding-window-1": '''
def length_of_longest_substring(s):
    last, start, best = {}, 0, 0
    for i, c in enumerate(s):
        start = max(start, last.get(c, -1) + 1)
        last[c] = i
        best = max(best, i - start + 1)
    return best
''',
"co-sliding-window-2": '''
def min_window(s, t):
    need, missing, left, best = collections.Counter(t), len(t), 0, ""
    for right, c in enumerate(s):
        if need[c] > 0:
            missing -= 1
        need[c] -= 1
        while missing == 0:
            if not best or right - left + 1 < len(best):
                best = s[left:right + 1]
            need[s[left]] += 1
            if need[s[left]] > 0:
                missing += 1
            left += 1
    return best
''',
"co-sliding-window-3": '''
def max_profit(prices):
    low, best = float("inf"), 0
    for p in prices:
        low = min(low, p)
        best = max(best, p - low)
    return best
''',
"co-stack-1": '''
def is_balanced(s):
    pairs, stack = {")": "(", "]": "[", "}": "{"}, []
    for c in s:
        if c in pairs:
            if not stack or stack.pop() != pairs[c]:
                return False
        else:
            stack.append(c)
    return not stack
''',
"co-stack-2": '''
class MinStack:
    def __init__(self):
        self.items = []
    def push(self, val):
        self.items.append((val, min(val, self.items[-1][1]) if self.items else val))
    def pop(self):
        self.items.pop()
    def top(self):
        return self.items[-1][0]
    def get_min(self):
        return self.items[-1][1]
''',
"co-stack-3": '''
def daily_temperatures(temps):
    out, stack = [0] * len(temps), []
    for i, t in enumerate(temps):
        while stack and temps[stack[-1]] < t:
            j = stack.pop()
            out[j] = i - j
        stack.append(i)
    return out
''',
"co-binary-search-1": '''
def search(nums, target):
    lo, hi = 0, len(nums) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if nums[mid] == target:
            return mid
        if nums[lo] <= nums[mid]:
            if nums[lo] <= target < nums[mid]:
                hi = mid - 1
            else:
                lo = mid + 1
        elif nums[mid] < target <= nums[hi]:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1
''',
"co-binary-search-2": '''
def min_eating_speed(piles, h):
    lo, hi = 1, max(piles)
    while lo < hi:
        mid = (lo + hi) // 2
        if sum((p + mid - 1) // mid for p in piles) <= h:
            hi = mid
        else:
            lo = mid + 1
    return lo
''',
"co-linked-list-1": '''
def reverse_list(head):
    prev = None
    while head:
        head.next, prev, head = prev, head, head.next
    return prev
''',
"co-linked-list-2": '''
def detect_cycle(head):
    slow = fast = head
    while fast and fast.next:
        slow, fast = slow.next, fast.next.next
        if slow is fast:
            while head is not slow:
                head, slow = head.next, slow.next
            return head
    return None
''',
"co-linked-list-3": '''
class LRUCache:
    def __init__(self, capacity):
        self.capacity, self.items = capacity, collections.OrderedDict()
    def get(self, key):
        if key not in self.items:
            return -1
        self.items.move_to_end(key)
        return self.items[key]
    def put(self, key, value):
        self.items[key] = value
        self.items.move_to_end(key)
        if len(self.items) > self.capacity:
            self.items.popitem(last=False)
''',
"co-trees-1": '''
def max_depth(root):
    return 1 + max(max_depth(root.left), max_depth(root.right)) if root else 0
''',
"co-trees-2": '''
def is_valid_bst(root, lo=float("-inf"), hi=float("inf")):
    if not root:
        return True
    return lo < root.val < hi and is_valid_bst(root.left, lo, root.val) and is_valid_bst(root.right, root.val, hi)
''',
"co-trees-3": '''
def lowest_common_ancestor(root, p, q):
    while True:
        if p < root.val and q < root.val:
            root = root.left
        elif p > root.val and q > root.val:
            root = root.right
        else:
            return root.val
''',
"co-trees-4": '''
def serialize(root):
    return f"{root.val} {serialize(root.left)} {serialize(root.right)}" if root else "#"

def deserialize(data):
    parts = iter(data.split())
    def build():
        v = next(parts)
        if v == "#":
            return None
        node = TreeNode(int(v))
        node.left, node.right = build(), build()
        return node
    return build()
''',
"co-trees-5": '''
def level_order(root):
    out, level = [], [root] if root else []
    while level:
        out.append([n.val for n in level])
        level = [c for n in level for c in (n.left, n.right) if c]
    return out
''',
"co-heap-1": '''
def find_kth_largest(nums, k):
    return heapq.nlargest(k, nums)[-1]
''',
"co-heap-2": '''
def merge_k_lists(lists):
    heap = [(n.val, i, n) for i, n in enumerate(lists) if n]
    heapq.heapify(heap)
    head = tail = ListNode(0)
    while heap:
        _, i, node = heapq.heappop(heap)
        tail.next = tail = node
        if node.next:
            heapq.heappush(heap, (node.next.val, i, node.next))
    return head.next
''',
"co-heap-3": '''
class MedianFinder:
    def __init__(self):
        self.low, self.high = [], []
    def add_num(self, num):
        heapq.heappush(self.high, -heapq.heappushpop(self.low, -num))
        if len(self.high) > len(self.low):
            heapq.heappush(self.low, -heapq.heappop(self.high))
    def find_median(self):
        return -self.low[0] if len(self.low) > len(self.high) else (self.high[0] - self.low[0]) / 2
''',
"co-graphs-1": '''
def num_islands(grid):
    count = 0
    for r in range(len(grid)):
        for c in range(len(grid[0])):
            if grid[r][c] != 1:
                continue
            count += 1
            stack = [(r, c)]
            while stack:
                y, x = stack.pop()
                if 0 <= y < len(grid) and 0 <= x < len(grid[0]) and grid[y][x] == 1:
                    grid[y][x] = 0
                    stack += [(y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)]
    return count
''',
"co-graphs-2": '''
def can_finish(num_courses, prerequisites):
    after, waiting = collections.defaultdict(list), [0] * num_courses
    for course, needed in prerequisites:
        after[needed].append(course)
        waiting[course] += 1
    ready = [c for c in range(num_courses) if not waiting[c]]
    for c in ready:
        for d in after[c]:
            waiting[d] -= 1
            if not waiting[d]:
                ready.append(d)
    return len(ready) == num_courses
''',
"co-graphs-3": '''
def clone_graph(node):
    copies = {}
    def copy(n):
        if n not in copies:
            copies[n] = GraphNode(n.val)
            copies[n].neighbors = [copy(m) for m in n.neighbors]
        return copies[n]
    return copy(node) if node else None
''',
"co-graphs-4": '''
def ladder_length(begin_word, end_word, words):
    left, level, steps = set(words) - {begin_word}, [begin_word], 1
    while level:
        if end_word in level:
            return steps
        near = [w for w in left if any(sum(a != b for a, b in zip(w, v)) == 1 for v in level)]
        left -= set(near)
        level, steps = near, steps + 1
    return 0
''',
"co-intervals-1": '''
def merge(intervals):
    out = []
    for start, end in sorted(intervals):
        if out and start <= out[-1][1]:
            out[-1][1] = max(out[-1][1], end)
        else:
            out.append([start, end])
    return out
''',
"co-intervals-2": '''
def min_meeting_rooms(intervals):
    events = sorted([(s, 1) for s, _ in intervals] + [(e, -1) for _, e in intervals])
    now = best = 0
    for _, change in events:
        now += change
        best = max(best, now)
    return best
''',
"co-dynamic-programming-1": '''
def climb_stairs(n):
    a, b = 1, 1
    for _ in range(n):
        a, b = b, a + b
    return a
''',
"co-dynamic-programming-2": '''
def coin_change(coins, amount):
    best = [0] + [float("inf")] * amount
    for a in range(1, amount + 1):
        best[a] = min((best[a - c] + 1 for c in coins if c <= a), default=float("inf"))
    return best[amount] if best[amount] < float("inf") else -1
''',
"co-dynamic-programming-3": '''
def length_of_lis(nums):
    tails = []
    for n in nums:
        i = bisect.bisect_left(tails, n)
        tails[i:i + 1] = [n]
    return len(tails)
''',
"co-dynamic-programming-4": '''
def word_break(s, words):
    ok = [True] + [False] * len(s)
    for i in range(1, len(s) + 1):
        ok[i] = any(s[:i].endswith(w) and ok[i - len(w)] for w in words)
    return ok[-1]
''',
}
