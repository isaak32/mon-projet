-- Arguments : adresse, domaine, puis deux rectangles (x1 y1 x2 y2) : l'écran de Jarvis et la place voulue.
on run argv
	set theURL to item 1 of argv
	set theHost to item 2 of argv
	set n to {}
	repeat with i from 3 to 10
		set end of n to (item i of argv) as integer
	end repeat
	tell application "Safari"
		set found to false
		repeat with w in windows
			if not found then
				try -- certaines fenêtres (réglages) n'ont pas d'onglets
				repeat with t in tabs of w
					try
						if not found and (URL of t) contains theHost then
							set current tab of w to t
							set miniaturized of w to false
							set index of w to 1
							set found to true
						end if
					end try
				end repeat
				end try
			end if
		end repeat
		if not found then make new document with properties {URL:theURL}
		activate
		delay 0.3
		try
			set b to bounds of window 1
			set cx to ((item 1 of b) + (item 3 of b)) / 2
			set cy to ((item 2 of b) + (item 4 of b)) / 2
			if cx ≥ (item 1 of n) and cx < (item 3 of n) and cy ≥ (item 2 of n) and cy < (item 4 of n) then
				set bounds of window 1 to {item 5 of n, item 6 of n, item 7 of n, item 8 of n}
			end if
		end try
	end tell
end run
